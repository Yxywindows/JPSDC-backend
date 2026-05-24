import crypto from 'node:crypto';
import { pool } from '../db/pool.js';

function hashPassword(password) {
  const salt = crypto.randomBytes(32).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
  return `pbkdf2:sha512:10000:${salt}:${hash}`;
}

const USERS = [
  ['u-001', 'admin', '平台管理员', 'admin@jsdc.cn', '13800000001', 'admin123', 'admin', 'verified', '平台管理员', null, '2024-01-01T00:00:00Z'],
  ['u-002', 'testuser', '测试用户', 'test@jsdc.cn', '13914763969', 'test123', 'user', 'verified', '测试用户', null, '2025-03-15T09:30:00Z'],
  ['u-003', 'sc_admin', '长三角数据中心管理员', 'sc@jsdc.cn', '13800000005', 'sc123', 'subcenter_admin', 'verified', '长三角数据中心管理员', 'geo-spatial', '2025-06-01T10:00:00Z'],
  ['u-user-002', 'researcher1', '张研究员', 'researcher1@jsdc.cn', '13800000003', 'research123', 'user', 'verified', '张研究员', null, '2025-08-10T08:00:00Z'],
  ['u-user-003', 'student1', '李同学', 'student1@jsdc.cn', '13800000004', 'student123', 'user', 'unverified', null, null, '2026-01-05T14:20:00Z'],
].map(([id, username, nickname, email, phone, password, role, realnameStatus, realname, subcenterId, createdAt]) => ({
  id, username, nickname, email, phone, password, role, realnameStatus, realname, subcenterId, createdAt,
}));

const USER_BY_ID = Object.fromEntries(USERS.map((u) => [u.id, u]));
const OLD_ID_MAP = { 'u-admin-001': 'u-001', 'u-user-001': 'u-002', 'u-sc-001': 'u-003' };

const ACCESS_USER_FIELDS = {
  'u-002': { name: '测试用户', email: 'test@jsdc.cn', phone: '13914763969', org: '南京大学地理与海洋科学学院' },
  'u-user-002': { name: '张研究员', email: 'researcher1@jsdc.cn', phone: '13800000003', org: '南京师范大学地理科学学院' },
  'u-user-003': { name: '李同学', email: 'student1@jsdc.cn', phone: '13800000004', org: '南京大学学生创新训练项目组' },
};

const PUBLICATION_TICKETS = [
  {
    ticketNo: 'PUB-DEMO-20260501-000001',
    submitterId: 'u-002',
    resourceName: '长三角城市热岛遥感监测数据集',
    status: 'center_pending_assign',
    createdAt: '2026-05-01T09:20:00Z',
    metadata: { abstract: '面向城市生态环境分析的多时相遥感指数与地表温度产品。', keywords: ['遥感', '城市热岛', '长三角'], subjects: ['地理空间'], submitterEmail: 'test@jsdc.cn' },
  },
  {
    ticketNo: 'PUB-DEMO-20260503-000002',
    submitterId: 'u-user-002',
    resourceName: '苏北农田土壤碳储量调查数据',
    status: 'assigned_to_subcenter',
    subcenterId: 'geo-spatial',
    assignedReviewerId: 'u-003',
    assignedById: 'u-001',
    assignedAt: '2026-05-04T10:00:00Z',
    createdAt: '2026-05-03T11:10:00Z',
    metadata: { abstract: '包含样点位置、土壤理化性质、碳密度估算结果和质量控制说明。', keywords: ['土壤', '碳储量', '农业生态'], subjects: ['农业科学', '生态环境'], submitterEmail: 'researcher1@jsdc.cn' },
  },
  {
    ticketNo: 'PUB-DEMO-20260506-000003',
    submitterId: 'u-002',
    resourceName: '洪泽湖湿地水鸟种群监测数据',
    status: 'subcenter_reviewing',
    subcenterId: 'geo-spatial',
    assignedReviewerId: 'u-003',
    assignedById: 'u-001',
    assignedAt: '2026-05-07T09:30:00Z',
    reviewStartedAt: '2026-05-07T15:00:00Z',
    createdAt: '2026-05-06T14:00:00Z',
    metadata: { abstract: '记录湿地保护区多季节鸟类样线调查、栖息地类型和观测频次。', keywords: ['湿地', '水鸟', '生物多样性'], subjects: ['生态环境'], submitterEmail: 'test@jsdc.cn' },
  },
  {
    ticketNo: 'PUB-DEMO-20260508-000004',
    submitterId: 'u-user-002',
    resourceName: '太湖蓝藻卫星遥感反演数据集',
    status: 'returned_for_revision',
    subcenterId: 'geo-spatial',
    assignedReviewerId: 'u-003',
    assignedById: 'u-001',
    assignedAt: '2026-05-09T09:30:00Z',
    reviewStartedAt: '2026-05-09T14:00:00Z',
    reviewedAt: '2026-05-10T16:00:00Z',
    reviewNote: '请补充反演模型精度验证说明和原始影像来源。',
    revisionCount: 1,
    createdAt: '2026-05-08T10:20:00Z',
    metadata: { abstract: '基于多源卫星影像的太湖蓝藻水华空间分布和时间序列产品。', keywords: ['太湖', '蓝藻', '水环境'], subjects: ['水环境', '遥感'], submitterEmail: 'researcher1@jsdc.cn' },
  },
  {
    ticketNo: 'PUB-DEMO-20260512-000005',
    submitterId: 'u-user-003',
    resourceName: '校园气象自动站分钟级观测数据',
    status: 'approved',
    subcenterId: 'geo-spatial',
    assignedReviewerId: 'u-003',
    assignedById: 'u-001',
    assignedAt: '2026-05-13T09:00:00Z',
    reviewStartedAt: '2026-05-13T10:00:00Z',
    reviewedAt: '2026-05-14T16:40:00Z',
    reviewNote: '元数据完整，质量控制说明清晰，同意发布。',
    createdAt: '2026-05-12T16:30:00Z',
    metadata: { abstract: '校园自动气象站分钟级温湿度、风速风向、降水和辐射观测数据。', keywords: ['气象', '自动站', '教学数据'], subjects: ['气象科学'], submitterEmail: 'student1@jsdc.cn' },
  },
  {
    ticketNo: 'PUB-DEMO-20260515-000006',
    submitterId: 'u-002',
    resourceName: '江苏沿海红树林遥感专题产品',
    status: 'published',
    subcenterId: 'geo-spatial',
    assignedReviewerId: 'u-003',
    assignedById: 'u-001',
    assignedAt: '2026-05-16T09:00:00Z',
    reviewStartedAt: '2026-05-16T13:30:00Z',
    reviewedAt: '2026-05-17T15:00:00Z',
    publishedAt: '2026-05-18T10:00:00Z',
    reviewNote: '数据质量符合发布要求。',
    createdAt: '2026-05-15T08:45:00Z',
    metadata: { abstract: '江苏沿海红树林斑块识别、年度变化和生态修复评估产品。', keywords: ['红树林', '海岸带', '遥感解译'], subjects: ['生态环境', '海岸带'], submitterEmail: 'test@jsdc.cn' },
  },
];

async function upsertUsers(client) {
  await client.query(`DELETE FROM notifications WHERE user_id = ANY($1::text[])`, [Object.keys(OLD_ID_MAP)]);

  for (const [oldId, newId] of Object.entries(OLD_ID_MAP)) {
    await client.query(
      `UPDATE users
       SET username = username || '__legacy_' || id,
           email = NULL,
           phone = NULL,
           updated_at = now()
       WHERE id = $1
         AND NOT EXISTS (SELECT 1 FROM users WHERE id = $2)`,
      [oldId, newId],
    );
  }

  for (const u of USERS) {
    await client.query(
      `INSERT INTO users
         (id, username, nickname, email, phone, password_hash, role, status,
          realname_status, realname, subcenter_id, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'active',$8,$9,$10,$11,now())
       ON CONFLICT (id) DO UPDATE SET
         username=EXCLUDED.username, nickname=EXCLUDED.nickname, email=EXCLUDED.email,
         phone=EXCLUDED.phone, role=EXCLUDED.role, status='active',
         realname_status=EXCLUDED.realname_status, realname=EXCLUDED.realname,
         subcenter_id=EXCLUDED.subcenter_id, created_at=EXCLUDED.created_at, updated_at=now()`,
      [u.id, u.username, u.nickname, u.email, u.phone, hashPassword(u.password), u.role, u.realnameStatus, u.realname, u.subcenterId, u.createdAt],
    );
  }
}

async function unifyAccessRequests(client) {
  for (const [oldId, newId] of Object.entries(OLD_ID_MAP)) {
    await client.query(`UPDATE access_requests SET user_id=$2 WHERE user_id=$1`, [oldId, newId]);
    await client.query(`UPDATE approval_records SET actor_id=$2 WHERE actor_id=$1`, [oldId, newId]);
    await client.query(`UPDATE operation_logs SET actor_id=$2 WHERE actor_id=$1`, [oldId, newId]);
    await client.query(`UPDATE publication_tickets SET submitter_id=$2 WHERE submitter_id=$1`, [oldId, newId]);
    await client.query(`UPDATE publication_tickets SET assigned_reviewer_id=$2 WHERE assigned_reviewer_id=$1`, [oldId, newId]);
    await client.query(`UPDATE publication_tickets SET assigned_by_id=$2 WHERE assigned_by_id=$1`, [oldId, newId]);
    await client.query(`UPDATE publication_ticket_logs SET actor_id=$2 WHERE actor_id=$1`, [oldId, newId]);
    await client.query(`UPDATE publication_mail_contacts SET sender_id=$2 WHERE sender_id=$1`, [oldId, newId]);
  }
  await client.query(`UPDATE access_requests SET main_reviewer_id='u-001' WHERE main_reviewer_id='u-admin-001'`);
  for (const [userId, info] of Object.entries(ACCESS_USER_FIELDS)) {
    await client.query(
      `UPDATE access_requests
       SET applicant_name=$2, applicant_email=$3, applicant_phone=$4,
           applicant_org=COALESCE(NULLIF(applicant_org, ''), $5)
       WHERE user_id=$1`,
      [userId, info.name, info.email, info.phone, info.org],
    );
    await client.query(`UPDATE approval_records SET actor_name=$2 WHERE actor_id=$1 AND actor_role='user'`, [userId, info.name]);
  }
  await client.query(`UPDATE approval_records SET actor_name='平台管理员' WHERE actor_id='u-001'`);
  await client.query(`UPDATE approval_records SET actor_id='u-003', actor_name='长三角数据中心管理员' WHERE actor_role='subcenter_admin'`);
  await client.query(`UPDATE operation_logs SET actor_name='平台管理员' WHERE actor_id='u-001'`);
  await client.query(
    `UPDATE access_requests
     SET rejection_reason = '申请材料不完整，请补充单位授权证明后重新提交。'
     WHERE status = 'subcenter_rejected'
       AND (rejection_reason IS NULL OR rejection_reason LIKE '%?%')`,
  );
}

async function deleteLegacyUsers(client) {
  await client.query(`DELETE FROM users WHERE id = ANY($1::text[])`, [Object.keys(OLD_ID_MAP)]);
}

async function rebuildAccessNotificationLogs(client) {
  await client.query(`DELETE FROM notification_send_logs`);
  const { rows } = await client.query(
    `SELECT id, request_no, user_id, applicant_name, applicant_email, applicant_phone,
            resource_name, status, created_at, updated_at, rejection_reason
     FROM access_requests ORDER BY created_at ASC, id ASC`,
  );

  const insertLog = async ({ request, type, channel, subject, body, createdAt }) => {
    const email = channel === 'email' ? request.applicant_email : null;
    const phone = channel === 'sms' ? request.applicant_phone : null;
    if ((channel === 'email' && !email) || (channel === 'sms' && !phone)) return;
    await client.query(
      `INSERT INTO notification_send_logs
         (request_id, user_id, recipient_name, email, phone, notification_type,
          channel, subject, body, status, sent_at, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'mock_sent',$10,$10)`,
      [request.id, request.user_id, request.applicant_name, email, phone, type, channel, subject, body, createdAt],
    );
  };

  for (const request of rows) {
    await insertLog({
      request,
      type: 'request_submitted',
      channel: 'email',
      subject: `数据访问申请已提交 - ${request.request_no}`,
      body: `${request.applicant_name}，您对《${request.resource_name}》的数据访问申请（${request.request_no}）已提交。`,
      createdAt: request.created_at,
    });

    if (request.status !== 'submitted' && request.status !== 'cancelled') {
      const type = request.status === 'main_rejected' ? 'main_rejected' : 'main_approved';
      await insertLog({
        request,
        type,
        channel: 'email',
        subject: `${type === 'main_rejected' ? '主中心审核未通过' : '主中心审核通过'} - ${request.request_no}`,
        body: type === 'main_rejected'
          ? `${request.applicant_name}，您的数据访问申请未通过主中心审核。原因：${request.rejection_reason ?? '请查看申请详情'}`
          : `${request.applicant_name}，您的数据访问申请已通过主中心审核，已转交分中心处理。`,
        createdAt: request.updated_at,
      });
    }

    if (['subcenter_approved', 'downloaded', 'expired'].includes(request.status)) {
      const body = `${request.applicant_name}，您的数据访问申请已通过分中心审核，请在授权范围内使用数据。`;
      await insertLog({ request, type: 'subcenter_approved', channel: 'email', subject: `分中心审核通过 - ${request.request_no}`, body, createdAt: request.updated_at });
      await insertLog({ request, type: 'subcenter_approved', channel: 'sms', subject: null, body, createdAt: request.updated_at });
    }

    if (request.status === 'subcenter_rejected') {
      const body = `${request.applicant_name}，您的数据访问申请未通过分中心审核。原因：${request.rejection_reason ?? '请查看申请详情'}`;
      await insertLog({ request, type: 'subcenter_rejected', channel: 'email', subject: `分中心审核未通过 - ${request.request_no}`, body, createdAt: request.updated_at });
      await insertLog({ request, type: 'subcenter_rejected', channel: 'sms', subject: null, body, createdAt: request.updated_at });
    }

    if (request.status === 'cancelled') {
      await insertLog({
        request,
        type: 'admin_cancel',
        channel: 'email',
        subject: `数据访问申请已撤回 - ${request.request_no}`,
        body: `${request.applicant_name}，您的数据访问申请已撤回。`,
        createdAt: request.updated_at,
      });
    }
  }
}

async function upsertPublicationTickets(client) {
  for (const ticket of PUBLICATION_TICKETS) {
    const submitter = USER_BY_ID[ticket.submitterId];
    const reviewer = ticket.assignedReviewerId ? USER_BY_ID[ticket.assignedReviewerId] : null;
    const assignedBy = ticket.assignedById ? USER_BY_ID[ticket.assignedById] : null;
    const updatedAt = ticket.publishedAt ?? ticket.reviewedAt ?? ticket.reviewStartedAt ?? ticket.assignedAt ?? ticket.createdAt;

    const { rows } = await client.query(
      `INSERT INTO publication_tickets
         (ticket_no, submitter_id, submitter_name, resource_type, resource_id,
          resource_name, resource_metadata, status, subcenter_id,
          assigned_reviewer_id, assigned_by_id, assigned_at, review_started_at,
          review_note, revision_count, reviewed_at, published_at,
          submitted_at, created_at, updated_at)
       VALUES ($1,$2,$3,'upload',NULL,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16,$17)
       ON CONFLICT (ticket_no) DO UPDATE SET
          submitter_id=EXCLUDED.submitter_id, submitter_name=EXCLUDED.submitter_name,
          resource_name=EXCLUDED.resource_name, resource_metadata=EXCLUDED.resource_metadata,
          status=EXCLUDED.status, subcenter_id=EXCLUDED.subcenter_id,
          assigned_reviewer_id=EXCLUDED.assigned_reviewer_id, assigned_by_id=EXCLUDED.assigned_by_id,
          assigned_at=EXCLUDED.assigned_at, review_started_at=EXCLUDED.review_started_at,
          review_note=EXCLUDED.review_note, revision_count=EXCLUDED.revision_count,
          reviewed_at=EXCLUDED.reviewed_at, published_at=EXCLUDED.published_at,
          submitted_at=EXCLUDED.submitted_at, created_at=EXCLUDED.created_at, updated_at=EXCLUDED.updated_at
       RETURNING id`,
      [
        ticket.ticketNo, ticket.submitterId, submitter.nickname, ticket.resourceName,
        JSON.stringify(ticket.metadata), ticket.status, ticket.subcenterId ?? null,
        ticket.assignedReviewerId ?? null, ticket.assignedById ?? null, ticket.assignedAt ?? null,
        ticket.reviewStartedAt ?? null, ticket.reviewNote ?? null, ticket.revisionCount ?? 0,
        ticket.reviewedAt ?? null, ticket.publishedAt ?? null, ticket.createdAt, updatedAt,
      ],
    );

    const ticketId = rows[0].id;
    await client.query(`DELETE FROM publication_ticket_logs WHERE ticket_id=$1`, [ticketId]);
    await client.query(`DELETE FROM publication_mail_contacts WHERE ticket_id=$1`, [ticketId]);

    await insertTicketLog(client, ticketId, ticket.submitterId, 'submitter', submitter.nickname, 'submit', null, 'center_pending_assign', null, ticket.createdAt);
    await insertMail(client, ticketId, 'submission_confirm', null, 'system', submitter.email, submitter.nickname, `数据发布申请已提交 - ${ticket.ticketNo}`, `${submitter.nickname}，您的数据发布申请《${ticket.resourceName}》已提交。`, ticket.createdAt);

    if (ticket.assignedAt) {
      await insertTicketLog(client, ticketId, ticket.assignedById, 'center_admin', assignedBy?.nickname ?? '平台管理员', 'assign', 'center_pending_assign', 'assigned_to_subcenter', '分发至地理空间智能与人地系统科学数据分中心。', ticket.assignedAt);
      await insertMail(client, ticketId, 'assigned_notify', ticket.assignedById, 'center_admin', reviewer?.email, reviewer?.nickname, `数据发布审核工单已分配 - ${ticket.ticketNo}`, `${reviewer?.nickname ?? '分中心管理员'}，工单《${ticket.resourceName}》已分配给您审核。`, ticket.assignedAt);
    }
    if (ticket.reviewStartedAt) {
      await insertTicketLog(client, ticketId, ticket.assignedReviewerId, 'subcenter_admin', reviewer?.nickname ?? '分中心管理员', 'start_review', 'assigned_to_subcenter', 'subcenter_reviewing', null, ticket.reviewStartedAt);
    }
    if (ticket.status === 'returned_for_revision') {
      await insertTicketLog(client, ticketId, ticket.assignedReviewerId, 'subcenter_admin', reviewer?.nickname ?? '分中心管理员', 'return_revision', 'subcenter_reviewing', 'returned_for_revision', ticket.reviewNote, ticket.reviewedAt);
      await insertMail(client, ticketId, 'revision_request', ticket.assignedReviewerId, 'subcenter_admin', submitter.email, submitter.nickname, `数据发布申请需要修改 - ${ticket.ticketNo}`, `${submitter.nickname}，您的发布申请需要修改：${ticket.reviewNote}`, ticket.reviewedAt);
    }
    if (['approved', 'published'].includes(ticket.status)) {
      await insertTicketLog(client, ticketId, ticket.assignedReviewerId, 'subcenter_admin', reviewer?.nickname ?? '分中心管理员', 'approve', 'subcenter_reviewing', 'approved', ticket.reviewNote, ticket.reviewedAt);
      await insertMail(client, ticketId, 'approved_notify', ticket.assignedReviewerId, 'subcenter_admin', submitter.email, submitter.nickname, `数据发布审核通过 - ${ticket.ticketNo}`, `${submitter.nickname}，您的发布申请《${ticket.resourceName}》已通过审核。`, ticket.reviewedAt);
    }
    if (ticket.status === 'published') {
      await insertTicketLog(client, ticketId, 'u-001', 'center_admin', '平台管理员', 'publish', 'approved', 'published', null, ticket.publishedAt);
      await insertMail(client, ticketId, 'published_notify', 'u-001', 'center_admin', submitter.email, submitter.nickname, `数据已正式发布 - ${ticket.ticketNo}`, `${submitter.nickname}，您的数据《${ticket.resourceName}》已正式发布。`, ticket.publishedAt);
    }
  }
}

async function insertTicketLog(client, ticketId, actorId, actorRole, actorName, action, fromStatus, toStatus, note, actedAt) {
  await client.query(
    `INSERT INTO publication_ticket_logs
       (ticket_id, actor_id, actor_role, actor_name, action, from_status, to_status, note, acted_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ticketId, actorId ?? null, actorRole, actorName ?? null, action, fromStatus, toStatus, note, actedAt],
  );
}

async function insertMail(client, ticketId, mailType, senderId, senderRole, recipientEmail, recipientName, subject, body, sentAt) {
  if (!recipientEmail) return;
  await client.query(
    `INSERT INTO publication_mail_contacts
       (ticket_id, mail_type, sender_id, sender_role, recipient_email, recipient_name, subject, body, sent_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ticketId, mailType, senderId ?? null, senderRole ?? 'system', recipientEmail, recipientName ?? null, subject, body, sentAt],
  );
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await upsertUsers(client);
    await unifyAccessRequests(client);
    await deleteLegacyUsers(client);
    await rebuildAccessNotificationLogs(client);
    await upsertPublicationTickets(client);
    await client.query('COMMIT');
    console.log('demo data unified with frontend user management users');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('unify demo data failed:', err);
  process.exit(1);
});
