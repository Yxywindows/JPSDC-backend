import { pool } from '../db/pool.js';

// Ensure notification_send_logs table exists on module load
await pool.query(`
  CREATE TABLE IF NOT EXISTS notification_send_logs (
    id                BIGSERIAL PRIMARY KEY,
    request_id        BIGINT,
    user_id           TEXT,
    recipient_name    TEXT,
    email             TEXT,
    phone             TEXT,
    notification_type TEXT NOT NULL,
    channel           TEXT NOT NULL CHECK (channel IN ('email', 'sms')),
    subject           TEXT,
    body              TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'mock_sent',
    sent_at           TIMESTAMPTZ DEFAULT now(),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`).catch((err) => console.warn('[notification] table ensure failed:', err.message));

await pool.query(`
  CREATE INDEX IF NOT EXISTS idx_nsl_request_id  ON notification_send_logs(request_id);
  CREATE INDEX IF NOT EXISTS idx_nsl_created_at  ON notification_send_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_nsl_type        ON notification_send_logs(notification_type);
`).catch(() => {});

async function insertLog({ requestId, userId, recipientName, email, phone, notificationType, channel, subject, body }) {
  await pool.query(
    `INSERT INTO notification_send_logs
       (request_id, user_id, recipient_name, email, phone,
        notification_type, channel, subject, body, status, sent_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'mock_sent', now())`,
    [
      requestId ?? null, userId ?? null, recipientName ?? null,
      email ?? null, phone ?? null,
      notificationType, channel, subject ?? null, body,
    ],
  );
}

/**
 * Mock-send an email. Prints to console and writes a log row.
 */
export async function sendEmailNotification({ userId, recipientName, email, requestId, notificationType, subject, body }) {
  console.log(
    `[MockEmail] ── ${notificationType} ──\nTo: ${email} (${recipientName})\nSubject: ${subject}\n${body}\n────────────────────────────`,
  );
  await insertLog({ requestId, userId, recipientName, email, phone: null, notificationType, channel: 'email', subject, body });
}

/**
 * Mock-send an SMS. Prints to console and writes a log row.
 */
export async function sendSmsNotification({ userId, recipientName, phone, requestId, notificationType, body }) {
  console.log(
    `[MockSMS] ── ${notificationType} ──\nTo: ${phone} (${recipientName})\n${body}\n────────────────────────────`,
  );
  await insertLog({ requestId, userId, recipientName, email: null, phone, notificationType, channel: 'sms', subject: null, body });
}

/**
 * Composite: send approval email + SMS for subcenter_approved.
 */
export async function sendApprovalNotification({
  userId, recipientName, email, phone,
  requestId, requestNo, resourceName,
  downloadUrl, allowedIps, createdAt, approvedAt, tokenExpiresAt,
}) {
  const ipStr = Array.isArray(allowedIps) && allowedIps.length > 0
    ? allowedIps.join('、')
    : '（未限制 IP）';
  const expStr = tokenExpiresAt
    ? new Date(tokenExpiresAt).toLocaleString('zh-CN')
    : '（未设定）';
  const createdStr = new Date(createdAt).toLocaleString('zh-CN');
  const approvedStr = new Date(approvedAt ?? Date.now()).toLocaleString('zh-CN');
  const urlDisplay = downloadUrl ?? '（待分中心颁发）';

  const subject = `【江苏省科学数据中心】您的数据访问申请已通过审批`;
  const emailBody = [
    `尊敬的 ${recipientName}：`,
    ``,
    `您的数据访问申请已获分中心审批通过。`,
    ``,
    `申请信息：`,
    `  申请编号：${requestNo}`,
    `  数据名称：${resourceName}`,
    `  审批结果：通过`,
    `  申请时间：${createdStr}`,
    `  审批时间：${approvedStr}`,
    ``,
    `下载信息：`,
    `  下载地址：${urlDisplay}`,
    `  绑定 IP：${ipStr}`,
    `  令牌有效期至：${expStr}`,
    ``,
    `请在授权范围内合理使用数据，如有疑问请联系分中心管理员。`,
    ``,
    `江苏省科学数据中心`,
  ].join('\n');

  const smsBody = `【JSDC】您的《${resourceName.slice(0, 18)}》访问申请已通过审批！` +
    `下载地址：${urlDisplay}，绑定IP：${ipStr}，有效期至：${expStr}。如有疑问请登录系统查看。`;

  const tasks = [];
  if (email) tasks.push(sendEmailNotification({ userId, recipientName, email, requestId, notificationType: 'subcenter_approved', subject, body: emailBody }));
  if (phone) tasks.push(sendSmsNotification({ userId, recipientName, phone, requestId, notificationType: 'subcenter_approved', body: smsBody }));
  await Promise.allSettled(tasks);
}

/**
 * Composite: send rejection email + SMS for subcenter_rejected.
 */
export async function sendRejectNotification({
  userId, recipientName, email, phone,
  requestId, requestNo, resourceName,
  rejectionReason, createdAt, rejectedAt,
}) {
  const reasonText = rejectionReason ?? '（未说明原因）';
  const createdStr = new Date(createdAt).toLocaleString('zh-CN');
  const rejectedStr = new Date(rejectedAt ?? Date.now()).toLocaleString('zh-CN');

  const subject = `【江苏省科学数据中心】您的数据访问申请未通过审批`;
  const emailBody = [
    `尊敬的 ${recipientName}：`,
    ``,
    `您的数据访问申请未能通过审批，具体信息如下。`,
    ``,
    `申请信息：`,
    `  申请编号：${requestNo}`,
    `  数据名称：${resourceName}`,
    `  审批结果：驳回`,
    `  申请时间：${createdStr}`,
    `  审批时间：${rejectedStr}`,
    ``,
    `驳回理由：${reasonText}`,
    ``,
    `如有疑问，请联系分中心管理员，或修改申请内容后重新提交。`,
    ``,
    `江苏省科学数据中心`,
  ].join('\n');

  const smsBody = `【JSDC】您的《${resourceName.slice(0, 18)}》访问申请未通过审批。` +
    `原因：${reasonText.slice(0, 30)}${reasonText.length > 30 ? '…' : ''}。如有疑问请登录系统查看。`;

  const tasks = [];
  if (email) tasks.push(sendEmailNotification({ userId, recipientName, email, requestId, notificationType: 'subcenter_rejected', subject, body: emailBody }));
  if (phone) tasks.push(sendSmsNotification({ userId, recipientName, phone, requestId, notificationType: 'subcenter_rejected', body: smsBody }));
  await Promise.allSettled(tasks);
}
