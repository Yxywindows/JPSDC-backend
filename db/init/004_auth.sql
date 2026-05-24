-- ============================================================
-- 004_auth.sql  用户认证表
-- 密码哈希格式: pbkdf2:sha512:<iterations>:<salt_hex>:<hash_hex>
-- 生产环境建议迁移为 bcrypt；当前使用 Node.js 内置 crypto.pbkdf2Sync
-- 种子数据见 src/scripts/seedAccessSystem.js
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  username        TEXT NOT NULL UNIQUE,
  nickname        TEXT NOT NULL,
  email           TEXT UNIQUE,
  phone           TEXT UNIQUE,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'admin', 'subcenter_admin')),
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending', 'disabled')),
  realname_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (realname_status IN ('unverified', 'pending', 'verified', 'rejected')),
  realname        TEXT,          -- 真实姓名（实名认证后填入）
  subcenter_id    TEXT,          -- 分中心管理员绑定的分中心 ID（外键由应用层校验）
  avatar_url      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_users_username     ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_role         ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_subcenter_id ON users(subcenter_id);
CREATE INDEX IF NOT EXISTS idx_users_email        ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_phone        ON users(phone);
