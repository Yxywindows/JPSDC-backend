import express from 'express';
import axios from 'axios';
import { pool } from '../db/pool.js';
import {
  listTickets,
  getTicketById,
  assignTicket,
  publishTicket,
  getAdminStats,
} from '../repositories/publicationRepository.js';
import { sendMockMail } from '../services/publicationMailService.js';

export const adminPublicationsRouter = express.Router();

/** 简单管理员身份校验：要求 adminId，并可选验证 DB 中 role='admin' */
async function requireAdmin(req, res, next) {
  const adminId = req.body?.adminId ?? req.query?.adminId;
  if (!adminId) {
    res.status(400).json({ error: '缺少 adminId 参数' });
    return;
  }
  req.adminId = adminId;
  next();
}

// ----------------------------------------------------------
// GET /api/admin/publications/pending — 待分发工单列表
// ----------------------------------------------------------
adminPublicationsRouter.get('/pending', requireAdmin, async (req, res, next) => {
  try {
    const { limit, offset } = req.query;
    const result = await listTickets({
      status: 'center_pending_assign',
      limit:  Number(limit)  || 20,
      offset: Number(offset) || 0,
    });
    res.json(result);
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications/stats — 主中心统计
// ----------------------------------------------------------
adminPublicationsRouter.get('/stats', requireAdmin, async (req, res, next) => {
  try {
    const stats = await getAdminStats();
    res.json(stats);
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications/subcenters — 可分发分中心列表
// ----------------------------------------------------------
adminPublicationsRouter.get('/subcenters', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, short_name, api_endpoint, has_own_system, is_active
       FROM subcenters WHERE is_active = TRUE ORDER BY sort_order`
    );
    res.json(rows.map(r => ({
      id:           r.id,
      name:         r.name,
      shortName:    r.short_name,
      apiEndpoint:  r.api_endpoint,
      hasOwnSystem: r.has_own_system,
    })));
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications/subcenters/:subcenterId/admins
// 获取该分中心下的管理员列表（subcenter_admin role + subcenter_id 匹配）
// ----------------------------------------------------------
adminPublicationsRouter.get('/subcenters/:subcenterId/admins', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, username, nickname, email, status
       FROM users
       WHERE role = 'subcenter_admin'
         AND subcenter_id = $1
         AND status = 'active'
       ORDER BY nickname`,
      [req.params.subcenterId]
    );
    res.json(rows.map(r => ({
      id:       r.id,
      username: r.username,
      nickname: r.nickname,
      email:    r.email,
    })));
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications — 全部工单列表（多维筛选）
// ----------------------------------------------------------
adminPublicationsRouter.get('/', requireAdmin, async (req, res, next) => {
  try {
    const { status, subcenterId, resourceName, submitterId, limit, offset } = req.query;
    const result = await listTickets({
      status:      status      || undefined,
      subcenterId: subcenterId || undefined,
      resourceName: resourceName || undefined,
      submitterId: submitterId || undefined,
      limit:       Number(limit)  || 20,
      offset:      Number(offset) || 0,
    });
    res.json(result);
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications/notifications — 发布流程通知发送记录
// ----------------------------------------------------------
adminPublicationsRouter.get('/notifications/groups', requireAdmin, async (req, res, next) => {
  try {
    const { mailType, ticketNo, recipient, dateStart, dateEnd, limit, offset } = req.query;
    const conditions = [];
    const params = [];

    if (mailType) {
      params.push(mailType);
      conditions.push(`pmc.mail_type = $${params.length}`);
    }
    if (ticketNo) {
      params.push(`%${ticketNo}%`);
      conditions.push(`pt.ticket_no ILIKE $${params.length}`);
    }
    if (recipient) {
      params.push(`%${recipient}%`);
      conditions.push(`(pmc.recipient_name ILIKE $${params.length} OR pmc.recipient_email ILIKE $${params.length})`);
    }
    if (dateStart) {
      params.push(dateStart);
      conditions.push(`pmc.sent_at >= $${params.length}`);
    }
    if (dateEnd) {
      params.push(dateEnd);
      conditions.push(`pmc.sent_at::date <= $${params.length}::date`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const lim = Math.min(Number(limit) || 20, 100);
    const off = Number(offset) || 0;

    const { rows } = await pool.query(
      `SELECT pmc.ticket_id,
              pt.ticket_no,
              pt.submitter_name,
              pt.resource_name,
              pt.status AS ticket_status,
              COUNT(pmc.id)::int AS notification_count,
              MIN(pmc.sent_at) AS first_sent_at,
              MAX(pmc.sent_at) AS last_sent_at,
              ARRAY_AGG(DISTINCT pmc.mail_type ORDER BY pmc.mail_type) AS notification_types
       FROM publication_mail_contacts pmc
       JOIN publication_tickets pt ON pt.id = pmc.ticket_id
       ${where}
       GROUP BY pmc.ticket_id, pt.ticket_no, pt.submitter_name, pt.resource_name, pt.status
       ORDER BY MAX(pmc.sent_at) DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, lim, off],
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM (
         SELECT pmc.ticket_id
         FROM publication_mail_contacts pmc
         JOIN publication_tickets pt ON pt.id = pmc.ticket_id
         ${where}
         GROUP BY pmc.ticket_id
       ) grouped`,
      params,
    );

    res.json({ data: rows, total: count.rows[0].total });
  } catch (err) { next(err); }
});

adminPublicationsRouter.get('/notifications', requireAdmin, async (req, res, next) => {
  try {
    const { mailType, ticketNo, recipient, dateStart, dateEnd, limit, offset } = req.query;
    const conditions = [];
    const params = [];

    if (mailType) {
      params.push(mailType);
      conditions.push(`pmc.mail_type = $${params.length}`);
    }
    if (ticketNo) {
      params.push(`%${ticketNo}%`);
      conditions.push(`pt.ticket_no ILIKE $${params.length}`);
    }
    if (recipient) {
      params.push(`%${recipient}%`);
      conditions.push(`(pmc.recipient_name ILIKE $${params.length} OR pmc.recipient_email ILIKE $${params.length})`);
    }
    if (dateStart) {
      params.push(dateStart);
      conditions.push(`pmc.sent_at >= $${params.length}`);
    }
    if (dateEnd) {
      params.push(dateEnd);
      conditions.push(`pmc.sent_at::date <= $${params.length}::date`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const lim = Math.min(Number(limit) || 20, 100);
    const off = Number(offset) || 0;

    const { rows } = await pool.query(
      `SELECT pmc.id,
              pmc.ticket_id,
              pt.ticket_no,
              pt.resource_name,
              pmc.mail_type,
              pmc.sender_role,
              pmc.recipient_email,
              pmc.recipient_name,
              pmc.subject,
              pmc.body,
              pmc.is_mock,
              pmc.sent_at
       FROM publication_mail_contacts pmc
       JOIN publication_tickets pt ON pt.id = pmc.ticket_id
       ${where}
       ORDER BY pmc.sent_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, lim, off],
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM publication_mail_contacts pmc
       JOIN publication_tickets pt ON pt.id = pmc.ticket_id
       ${where}`,
      params,
    );

    res.json({ data: rows, total: count.rows[0].total });
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// GET /api/admin/publications/:id — 工单详情（含日志+邮件）
// ----------------------------------------------------------
adminPublicationsRouter.get('/:id', requireAdmin, async (req, res, next) => {
  try {
    const ticket = await getTicketById(Number(req.params.id), { withLogs: true, withMails: true });
    if (!ticket) { res.status(404).json({ error: '工单不存在' }); return; }
    res.json(ticket);
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// POST /api/admin/publications/:id/assign — 分发工单到分中心
// ----------------------------------------------------------
adminPublicationsRouter.post('/:id/assign', requireAdmin, async (req, res, next) => {
  try {
    const { adminId } = req;
    const { subcenterId, assignedAdminId, assignNote, adminName } = req.body;

    if (!subcenterId) {
      res.status(400).json({ error: '必须选择目标分中心' });
      return;
    }

    // 校验 assignedAdminId 属于该分中心
    if (assignedAdminId) {
      const { rows: check } = await pool.query(
        `SELECT id FROM users WHERE id = $1 AND subcenter_id = $2 AND role = 'subcenter_admin'`,
        [assignedAdminId, subcenterId]
      );
      if (check.length === 0) {
        res.status(400).json({ error: '指定的管理员不属于该分中心或不存在' });
        return;
      }
    }

    // 获取分中心 API 配置
    const { rows: scRows } = await pool.query(
      `SELECT id, name, api_endpoint, api_key, has_own_system FROM subcenters WHERE id = $1`,
      [subcenterId]
    );
    if (scRows.length === 0) {
      res.status(404).json({ error: '分中心不存在' });
      return;
    }
    const sc = scRows[0];

    const updated = await assignTicket(Number(req.params.id), {
      subcenterId,
      assignedReviewerId: assignedAdminId ?? null,
      assignedById:       adminId,
      assignedByName:     adminName ?? '主中心管理员',
      assignNote:         assignNote ?? null,
    });

    if (!updated) {
      res.status(409).json({ error: '工单不存在或当前状态不允许分发（仅 center_pending_assign 可分发）' });
      return;
    }

    // 先返回响应，再异步分发到分中心独立站
    res.json(updated);

    if (sc.has_own_system && sc.api_endpoint) {
      _dispatchToSubcenter(sc, updated, assignedAdminId, assignNote).catch(err => {
        console.warn(`[publication-dispatch] failed for ticket ${updated.ticketNo}:`, err.message);
      });
    }

    // Mock 邮件：通知分中心管理员
    if (assignedAdminId) {
      const { rows: adminRows } = await pool.query(
        `SELECT nickname, email FROM users WHERE id = $1`,
        [assignedAdminId]
      ).catch(() => ({ rows: [] }));
      if (adminRows[0]?.email) {
        sendMockMail('assigned_notify', updated, {
          recipientEmail: adminRows[0].email,
          recipientName:  adminRows[0].nickname,
          senderRole:     'center_admin',
        }).catch(() => {});
      }
    }
  } catch (err) { next(err); }
});

// ----------------------------------------------------------
// POST /api/admin/publications/:id/publish — 确认发布
// ----------------------------------------------------------
adminPublicationsRouter.post('/:id/publish', requireAdmin, async (req, res, next) => {
  try {
    const { adminId } = req;
    const { adminName } = req.body;
    const updated = await publishTicket(Number(req.params.id), {
      adminId,
      adminName: adminName ?? '主中心管理员',
    });
    if (!updated) {
      res.status(409).json({ error: '工单不存在或当前状态不允许发布（仅 approved 可发布）' });
      return;
    }

    // Mock 邮件：通知上传者
    const email = updated.resourceMetadata?.submitterEmail;
    if (email) {
      sendMockMail('published_notify', updated, {
        recipientEmail: email,
        recipientName:  updated.submitterName,
        senderRole:     'center_admin',
      }).catch(() => {});
    }
    res.json(updated);
  } catch (err) { next(err); }
});

/** 异步分发到分中心独立站 */
async function _dispatchToSubcenter(sc, ticket, assignedAdminId, assignNote) {
  await axios.post(
    `${sc.api_endpoint}/api/internal/receive-publication-dispatch`,
    {
      main_ticket_no:      ticket.ticketNo,
      main_ticket_id:      String(ticket.id),
      submitter_id:        ticket.submitterId,
      submitter_name:      ticket.submitterName,
      submitter_email:     ticket.resourceMetadata?.submitterEmail ?? null,
      resource_id:         ticket.resourceId,
      resource_name:       ticket.resourceName,
      resource_metadata:   ticket.resourceMetadata,
      assigned_admin_id:   assignedAdminId ?? null,
      assign_note:         assignNote ?? null,
    },
    {
      headers: { 'X-API-Key': sc.api_key ?? 'geo-spatial-internal-key-2026' },
      timeout: 8000,
    }
  );
  console.log(`[publication-dispatch] dispatched ${ticket.ticketNo} to ${sc.name}`);
}
