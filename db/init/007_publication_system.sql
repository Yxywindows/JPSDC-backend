-- ============================================================
-- 007_publication_system.sql
-- 数据多级发布审核系统：主中心表（scidata 数据库）
--
-- 所有 DDL 使用 IF NOT EXISTS，可在已运行容器上安全执行：
--   docker exec -i <postgres-container> psql -U scidata -d scidata \
--     < jiangsu-center/backend/db/init/007_publication_system.sql
-- ============================================================

-- ----------------------------------------------------------
-- 1. publication_tickets — 发布审核工单主表
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS publication_tickets (
  id                    BIGSERIAL    PRIMARY KEY,
  ticket_no             TEXT         NOT NULL UNIQUE,          -- PUB-YYYYMMDD-NNNNNN

  -- 提交人（引用已有 users 表）
  submitter_id          TEXT         NOT NULL REFERENCES users(id),
  submitter_name        TEXT         NOT NULL,                 -- 冗余，防用户名变更

  -- 资源信息
  resource_type         TEXT         NOT NULL DEFAULT 'kxsj'
                          CHECK (resource_type IN ('kxsj', 'upload')),
  resource_id           TEXT,                                  -- kxsj_resources.source_id；新上传时 NULL
  resource_name         TEXT         NOT NULL,                 -- 冗余
  resource_metadata     JSONB        NOT NULL DEFAULT '{}'::jsonb,  -- 申请表单内容

  -- 状态机（8 态）
  status                TEXT         NOT NULL DEFAULT 'center_pending_assign'
                          CHECK (status IN (
                            'center_pending_assign',           -- 主中心待分发（初始）
                            'assigned_to_subcenter',           -- 已分发至分中心
                            'subcenter_reviewing',             -- 分中心审核中
                            'returned_for_revision',           -- 退回修改
                            'approved',                        -- 审核通过，待发布
                            'rejected',                        -- 审核驳回（终态）
                            'published',                       -- 已发布（终态）
                            'withdrawn'                        -- 已撤回（终态）
                          )),

  -- 分发信息（引用已有 subcenters 和 users 表）
  subcenter_id          TEXT         REFERENCES subcenters(id),
  assigned_reviewer_id  TEXT         REFERENCES users(id),     -- 指定分中心审核人
  assigned_by_id        TEXT         REFERENCES users(id),     -- 执行分发的主中心管理员
  assigned_at           TIMESTAMPTZ,

  -- 审核信息
  review_started_at     TIMESTAMPTZ,
  review_note           TEXT,                                  -- 最终审核意见
  revision_count        SMALLINT     NOT NULL DEFAULT 0,       -- 累计退回次数

  -- 分发备注（主中心管理员填写）
  assign_note           TEXT,

  -- 审核完成时间（分中心回调时写入）
  reviewed_at           TIMESTAMPTZ,

  -- 发布
  published_at          TIMESTAMPTZ,

  -- submitted_at 语义上等同 created_at，冗余存储便于查询
  submitted_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- 已有数据库补列（IF NOT EXISTS 保证幂等）
ALTER TABLE publication_tickets ADD COLUMN IF NOT EXISTS assign_note   TEXT;
ALTER TABLE publication_tickets ADD COLUMN IF NOT EXISTS reviewed_at   TIMESTAMPTZ;
ALTER TABLE publication_tickets ADD COLUMN IF NOT EXISTS submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_pt_submitter_id  ON publication_tickets(submitter_id);
CREATE INDEX IF NOT EXISTS idx_pt_status        ON publication_tickets(status);
CREATE INDEX IF NOT EXISTS idx_pt_subcenter_id  ON publication_tickets(subcenter_id);
CREATE INDEX IF NOT EXISTS idx_pt_reviewer_id   ON publication_tickets(assigned_reviewer_id);
CREATE INDEX IF NOT EXISTS idx_pt_resource      ON publication_tickets(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_pt_created_at    ON publication_tickets(created_at DESC);

-- ----------------------------------------------------------
-- 2. publication_ticket_logs — 工单操作流水
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS publication_ticket_logs (
  id            BIGSERIAL    PRIMARY KEY,
  ticket_id     BIGINT       NOT NULL REFERENCES publication_tickets(id) ON DELETE CASCADE,
  actor_id      TEXT,                                          -- NULL = 系统自动操作
  actor_role    TEXT         NOT NULL
                  CHECK (actor_role IN (
                    'submitter', 'center_admin', 'subcenter_admin', 'system'
                  )),
  actor_name    TEXT,                                          -- 冗余
  action        TEXT         NOT NULL
                  CHECK (action IN (
                    'submit',           -- 首次提交
                    'resubmit',         -- 修改后重新提交
                    'assign',           -- 主中心分发
                    'reassign',         -- 主中心重新分配
                    'start_review',     -- 分中心开始审核
                    'approve',          -- 审核通过
                    'reject',           -- 审核驳回
                    'return_revision',  -- 退回修改
                    'publish',          -- 确认发布
                    'withdraw',         -- 撤回
                    'system_note'       -- 系统备注（无状态变更）
                  )),
  from_status   TEXT,                                          -- 操作前状态
  to_status     TEXT,                                          -- 操作后状态
  note          TEXT,                                          -- 操作备注/理由
  metadata_snap JSONB,                                         -- resubmit 时保存修改前快照
  acted_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ptl_ticket_id ON publication_ticket_logs(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ptl_actor_id  ON publication_ticket_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_ptl_acted_at  ON publication_ticket_logs(acted_at DESC);

-- ----------------------------------------------------------
-- 3. publication_mail_contacts — Mock 邮件记录
-- ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS publication_mail_contacts (
  id              BIGSERIAL    PRIMARY KEY,
  ticket_id       BIGINT       NOT NULL REFERENCES publication_tickets(id) ON DELETE CASCADE,
  mail_type       TEXT         NOT NULL
                    CHECK (mail_type IN (
                      'submission_confirm',       -- 提交成功 → 上传者
                      'assigned_notify',          -- 已分发 → 分中心管理员
                      'review_started_notify',    -- 开始审核 → 上传者
                      'revision_request',         -- 退回修改 → 上传者
                      'approved_notify',          -- 审核通过 → 上传者
                      'rejected_notify',          -- 审核驳回 → 上传者
                      'published_notify'          -- 发布成功 → 上传者
                    )),
  sender_id       TEXT         REFERENCES users(id),
  sender_role     TEXT,
  recipient_email TEXT         NOT NULL,
  recipient_name  TEXT,
  subject         TEXT         NOT NULL,
  body            TEXT         NOT NULL,
  is_mock         BOOL         NOT NULL DEFAULT TRUE,          -- Demo 阶段始终 TRUE
  sent_at         TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pmc_ticket_id ON publication_mail_contacts(ticket_id);
CREATE INDEX IF NOT EXISTS idx_pmc_sent_at   ON publication_mail_contacts(sent_at DESC);
