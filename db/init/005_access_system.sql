-- ============================================================
-- 005_access_system.sql  数据访问申请系统
-- 包含：subcenters / resource_subcenter_map / access_requests /
--       approval_records / dispatch_records / notifications /
--       operation_logs
-- ============================================================

-- ============================================================
-- 分中心注册表
-- ============================================================
CREATE TABLE IF NOT EXISTS subcenters (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  short_name      TEXT,
  kxsj_code       SMALLINT UNIQUE REFERENCES kxsj_centers(code) ON DELETE SET NULL,
  description     TEXT,
  is_active       BOOL NOT NULL DEFAULT TRUE,
  has_own_system  BOOL NOT NULL DEFAULT FALSE,   -- 是否有独立后端
  api_endpoint    TEXT,                           -- 分中心 API 基础地址
  api_key         TEXT,                           -- 主中心→分中心通信共享密钥
  contact_email   TEXT,                           -- Mock 联系邮箱
  sort_order      SMALLINT NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sc_kxsj_code ON subcenters(kxsj_code);
CREATE INDEX IF NOT EXISTS idx_sc_is_active ON subcenters(is_active);

-- ============================================================
-- 数据 Root ID 与分中心映射表（可配置，不写死在前端）
-- 查找逻辑优先级：
--   1. resource_subcenter_map 中的显式记录（最高优先级，支持覆盖）
--   2. kxsj 资源：通过 kxsj_resources.center_code → subcenters.kxsj_code 自动推导
--   3. geo 资源：固定映射到 id='geo-spatial' 的分中心
--   4. dataset：仅靠本表，无隐式推导
-- ============================================================
CREATE TABLE IF NOT EXISTS resource_subcenter_map (
  id              BIGSERIAL PRIMARY KEY,
  resource_type   TEXT NOT NULL CHECK (resource_type IN ('dataset', 'kxsj', 'geo')),
  resource_id     TEXT NOT NULL,
  subcenter_id    TEXT NOT NULL REFERENCES subcenters(id) ON DELETE CASCADE,
  priority        SMALLINT NOT NULL DEFAULT 0,   -- 多条映射时取最高优先级
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (resource_type, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_rsm_type_id   ON resource_subcenter_map(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_rsm_subcenter ON resource_subcenter_map(subcenter_id);

-- ============================================================
-- 数据访问申请主表
-- ============================================================
CREATE TABLE IF NOT EXISTS access_requests (
  id              BIGSERIAL PRIMARY KEY,
  request_no      TEXT NOT NULL UNIQUE,   -- 申请编号 REQ-YYYYMMDD-NNNNNN

  -- 申请人信息
  user_id         TEXT NOT NULL REFERENCES users(id),
  applicant_name  TEXT NOT NULL,          -- 使用者姓名
  applicant_org   TEXT NOT NULL,          -- 使用者单位
  applicant_email TEXT,                   -- 模拟邮箱（不发真实邮件）
  applicant_phone TEXT,                   -- 模拟手机号（不发真实短信）
  applicant_ip    INET,                   -- 申请时 IP

  -- 数据资源信息（提交时快照）
  resource_id     TEXT NOT NULL,          -- datasets.guid::text 或 kxsj/geo source_id
  resource_type   TEXT NOT NULL DEFAULT 'dataset'
    CHECK (resource_type IN ('dataset', 'kxsj', 'geo')),
  resource_name   TEXT NOT NULL,          -- 数据名称（快照）
  resource_detail TEXT,                   -- 数据详情摘要（快照，含 DOI/CSTR 等）
  subcenter_id    TEXT REFERENCES subcenters(id),  -- 目标分中心

  -- 申请内容
  purpose         TEXT NOT NULL,
  use_scenario    TEXT
    CHECK (use_scenario IS NULL OR
           use_scenario IN ('research', 'education', 'government', 'commercial', 'other')),
  expected_duration TEXT,
  attachment_path TEXT,                   -- 附件路径（预留）
  attachment_id   TEXT,                   -- 附件 ID（预留）

  -- 状态机
  -- 流转顺序：submitted → (main_rejected | pending_subcenter)
  --           pending_subcenter → (subcenter_approved | subcenter_rejected)
  --           subcenter_approved → (downloaded | expired)
  --           任意状态 → cancelled（用户撤销，仅 submitted 可撤）
  status          TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN (
      'submitted',           -- 已提交，待主中心审核
      'main_rejected',       -- 主中心已拒绝
      'pending_subcenter',   -- 已分发至分中心，待分中心审核
      'subcenter_approved',  -- 分中心已批准，可下载
      'subcenter_rejected',  -- 分中心已拒绝
      'downloaded',          -- 已完成下载（download_count >= 1）
      'expired',             -- 下载链接已过期
      'cancelled'            -- 申请人已撤销
    )),

  -- 主中心审核
  main_reviewer_id  TEXT REFERENCES users(id),
  main_reviewed_at  TIMESTAMPTZ,
  main_review_note  TEXT,

  -- 分中心审核结果（由分中心回传后镜像到此）
  subcenter_reviewer      TEXT,
  subcenter_reviewed_at   TIMESTAMPTZ,
  subcenter_review_note   TEXT,
  rejection_reason        TEXT,           -- 最终驳回理由（任一级驳回时填入）

  -- 下载令牌（由分中心颁发）
  download_token          TEXT UNIQUE,
  download_url            TEXT,
  download_token_expires_at TIMESTAMPTZ,
  download_count          INT NOT NULL DEFAULT 0,
  max_downloads           INT NOT NULL DEFAULT 3,
  allowed_ips             INET[],         -- 绑定 IP 白名单

  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ar_user_id    ON access_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_ar_status     ON access_requests(status);
CREATE INDEX IF NOT EXISTS idx_ar_subcenter  ON access_requests(subcenter_id);
CREATE INDEX IF NOT EXISTS idx_ar_resource   ON access_requests(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_ar_created_at ON access_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ar_token      ON access_requests(download_token)
  WHERE download_token IS NOT NULL;

-- ============================================================
-- 审批记录表（每一次审批操作的完整流水）
-- ============================================================
CREATE TABLE IF NOT EXISTS approval_records (
  id          BIGSERIAL PRIMARY KEY,
  request_id  BIGINT NOT NULL REFERENCES access_requests(id) ON DELETE CASCADE,
  actor_id    TEXT NOT NULL,              -- 操作人 ID，'system' 表示自动操作
  actor_role  TEXT NOT NULL
    CHECK (actor_role IN ('user', 'admin', 'subcenter_admin', 'system')),
  actor_name  TEXT,
  action      TEXT NOT NULL
    CHECK (action IN (
      'submit',
      'main_approve',
      'main_reject',
      'dispatch',
      'subcenter_approve',
      'subcenter_reject',
      'download',
      'expire',
      'cancel'
    )),
  note        TEXT,                       -- 审批意见或驳回理由
  acted_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aprec_request_id ON approval_records(request_id);
CREATE INDEX IF NOT EXISTS idx_aprec_actor_id   ON approval_records(actor_id);
CREATE INDEX IF NOT EXISTS idx_aprec_acted_at   ON approval_records(acted_at DESC);

-- ============================================================
-- 分发记录表（主中心→分中心分发过程追踪）
-- ============================================================
CREATE TABLE IF NOT EXISTS dispatch_records (
  id              BIGSERIAL PRIMARY KEY,
  request_id      BIGINT NOT NULL REFERENCES access_requests(id) ON DELETE CASCADE,
  resource_id     TEXT NOT NULL,
  subcenter_id    TEXT NOT NULL REFERENCES subcenters(id),
  dispatch_source TEXT NOT NULL DEFAULT 'auto'
    CHECK (dispatch_source IN ('auto', 'manual')),
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'pending',   -- 等待分发
      'success',   -- 分发成功
      'failed',    -- 分发失败（网络/API 错误）
      'skipped'    -- 跳过（分中心无自建系统，主中心代为审批）
    )),
  attempts        INT NOT NULL DEFAULT 0,
  last_error      TEXT,
  dispatched_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dr_request_id ON dispatch_records(request_id);
CREATE INDEX IF NOT EXISTS idx_dr_subcenter  ON dispatch_records(subcenter_id);
CREATE INDEX IF NOT EXISTS idx_dr_status     ON dispatch_records(status);

-- ============================================================
-- 站内通知表（Mock 通知，不发真实邮件/短信）
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT NOT NULL
    CHECK (type IN (
      'request_submitted',
      'main_approved',
      'main_rejected',
      'subcenter_approved',
      'subcenter_rejected',
      'download_expiring',
      'system'
    )),
  title       TEXT NOT NULL,
  body        TEXT,
  request_id  BIGINT REFERENCES access_requests(id) ON DELETE SET NULL,
  is_read     BOOL NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notif_user_id    ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notif_unread     ON notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX IF NOT EXISTS idx_notif_created_at ON notifications(created_at DESC);

-- ============================================================
-- 操作日志表（替代前端 Zustand adminOperationLogStore）
-- ============================================================
CREATE TABLE IF NOT EXISTS operation_logs (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    TEXT,                        -- NULL 表示系统自动
  actor_role  TEXT,
  actor_name  TEXT,
  module      TEXT NOT NULL
    CHECK (module IN ('auth', 'access_request', 'user_mgmt', 'system', 'data_mgmt')),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  detail      JSONB,
  ip          INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_oplogs_actor_id   ON operation_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_oplogs_module     ON operation_logs(module);
CREATE INDEX IF NOT EXISTS idx_oplogs_created_at ON operation_logs(created_at DESC);
