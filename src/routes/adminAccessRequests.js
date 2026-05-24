import express from 'express';
import { pool } from '../db/pool.js';
import {
  listAllRequests,
  getRequestByIdAdmin,
  prepareRedispatch,
  adminCancelRequest,
  adminApproveAndDispatch,
  adminMainReject,
} from '../repositories/accessRequestRepository.js';
import { httpDispatch } from '../services/dispatchService.js';

export const adminRouter = express.Router();

/** GET /api/admin/notifications/groups */
adminRouter.get('/notifications/groups', async (req, res, next) => {
  try {
    const { notificationType, channel, status, dateStart, dateEnd, requestNo, limit, offset } = req.query;

    const conditions = [];
    const params = [];
    let i = 1;

    if (requestNo) { conditions.push(`ar.request_no ILIKE $${i++}`); params.push(`%${requestNo}%`); }
    if (notificationType) { conditions.push(`n.notification_type = $${i++}`); params.push(notificationType); }
    if (channel) { conditions.push(`n.channel = $${i++}`); params.push(channel); }
    if (status) { conditions.push(`n.status = $${i++}`); params.push(status); }
    if (dateStart) { conditions.push(`n.created_at >= $${i++}`); params.push(dateStart); }
    if (dateEnd) { conditions.push(`n.created_at::date <= $${i++}::date`); params.push(dateEnd); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const lim = Math.min(Number(limit) || 20, 100);
    const off = Number(offset) || 0;

    const { rows } = await pool.query(
      `SELECT n.request_id,
              ar.request_no,
              ar.applicant_name,
              ar.resource_name,
              ar.status AS request_status,
              COUNT(n.id)::int AS notification_count,
              COUNT(n.id) FILTER (WHERE n.channel = 'email')::int AS email_count,
              COUNT(n.id) FILTER (WHERE n.channel = 'sms')::int AS sms_count,
              MIN(n.created_at) AS first_sent_at,
              MAX(n.created_at) AS last_sent_at,
              ARRAY_AGG(DISTINCT n.notification_type ORDER BY n.notification_type) AS notification_types
       FROM notification_send_logs n
       LEFT JOIN access_requests ar ON ar.id = n.request_id
       ${where}
       GROUP BY n.request_id, ar.request_no, ar.applicant_name, ar.resource_name, ar.status
       ORDER BY MAX(n.created_at) DESC
       LIMIT $${i++} OFFSET $${i++}`,
      [...params, lim, off],
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM (
         SELECT n.request_id
         FROM notification_send_logs n
         LEFT JOIN access_requests ar ON ar.id = n.request_id
         ${where}
         GROUP BY n.request_id
       ) grouped`,
      params,
    );

    res.json({ data: rows, total: count.rows[0].total });
  } catch (err) {
    next(err);
  }
});

/** GET /api/admin/notifications */
adminRouter.get('/notifications', async (req, res, next) => {
  try {
    const { notificationType, channel, status, dateStart, dateEnd, requestNo, limit, offset } = req.query;

    const conditions = [];
    const params = [];
    let i = 1;

    if (requestNo) { conditions.push(`ar.request_no ILIKE $${i++}`); params.push(`%${requestNo}%`); }
    if (notificationType) { conditions.push(`n.notification_type = $${i++}`); params.push(notificationType); }
    if (channel) { conditions.push(`n.channel = $${i++}`); params.push(channel); }
    if (status) { conditions.push(`n.status = $${i++}`); params.push(status); }
    if (dateStart) { conditions.push(`n.created_at >= $${i++}`); params.push(dateStart); }
    if (dateEnd) { conditions.push(`n.created_at::date <= $${i++}::date`); params.push(dateEnd); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const lim = Math.min(Number(limit) || 20, 100);
    const off = Number(offset) || 0;

    const { rows } = await pool.query(
      `SELECT n.id, n.request_id, n.user_id, n.recipient_name, n.email, n.phone,
              n.notification_type, n.channel, n.subject, n.body, n.status, n.sent_at, n.created_at,
              ar.request_no
       FROM notification_send_logs n
       LEFT JOIN access_requests ar ON ar.id = n.request_id
       ${where}
       ORDER BY n.created_at DESC
       LIMIT $${i++} OFFSET $${i++}`,
      [...params, lim, off],
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM notification_send_logs n
       LEFT JOIN access_requests ar ON ar.id = n.request_id
       ${where}`,
      params,
    );

    res.json({ data: rows, total: count.rows[0].total });
  } catch (err) {
    next(err);
  }
});

/** GET /api/admin/subcenters */
adminRouter.get('/subcenters', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, short_name, is_active, has_own_system
       FROM subcenters WHERE is_active = TRUE ORDER BY sort_order`,
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

/** GET /api/admin/access-requests */
adminRouter.get('/access-requests', async (req, res, next) => {
  try {
    const { status, dateStart, dateEnd, subcenterId, userSearch, resourceName, resourceId, limit, offset } = req.query;
    const result = await listAllRequests({
      status: status || null,
      dateStart: dateStart || null,
      dateEnd: dateEnd || null,
      subcenterId: subcenterId || null,
      userSearch: userSearch || null,
      resourceName: resourceName || null,
      resourceId: resourceId || null,
      limit: Math.min(Number(limit) || 20, 100),
      offset: Number(offset) || 0,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/** GET /api/admin/access-requests/:id */
adminRouter.get('/access-requests/:id', async (req, res, next) => {
  try {
    const detail = await getRequestByIdAdmin(Number(req.params.id));
    if (!detail) { res.status(404).json({ error: '申请不存在' }); return; }
    res.json(detail);
  } catch (err) {
    next(err);
  }
});

/** POST /api/admin/access-requests/:id/redispatch */
adminRouter.post('/access-requests/:id/redispatch', async (req, res, next) => {
  try {
    const { actorId = 'admin', actorName = '管理员' } = req.body;
    const info = await prepareRedispatch(Number(req.params.id), actorId, actorName);

    res.json({ success: true, requestNo: info.requestNo, hasOwnSystem: info.hasOwnSystem });

    if (info.hasOwnSystem && info.apiEndpoint) {
      httpDispatch(
        info.requestId,
        info.subcenterId,
        info.apiEndpoint,
        info.apiKey,
        {
          main_request_no: info.requestNo,
          main_request_id: String(info.requestId),
          user_id: info.userId,
          user_name: info.applicantName,
          user_institution: info.applicantOrg,
          user_email: info.applicantEmail ?? null,
          user_phone: info.applicantPhone ?? null,
          resource_id: info.resourceId,
          resource_name: info.resourceName,
          purpose: info.purpose,
          use_scenario: info.useScenario ?? null,
          resource_detail: info.resourceDetail ?? null,
          applicant_ip: info.applicantIp ?? null,
          attachment_path: info.attachmentPath ?? null,
        },
      ).catch(() => {});
    }
  } catch (err) {
    next(err);
  }
});

/** POST /api/admin/access-requests/:id/approve — 主中心审核通过并分发至分中心 */
adminRouter.post('/access-requests/:id/approve', async (req, res, next) => {
  try {
    const { actorId = 'admin', actorName = '管理员', note, subcenterId } = req.body;
    const info = await adminApproveAndDispatch(Number(req.params.id), actorId, actorName, note, subcenterId);

    res.json({ success: true, requestNo: info.requestNo, hasOwnSystem: info.hasOwnSystem });

    if (info.hasOwnSystem && info.apiEndpoint) {
      httpDispatch(
        info.requestId,
        info.subcenterId,
        info.apiEndpoint,
        info.apiKey,
        {
          main_request_no: info.requestNo,
          main_request_id: String(info.requestId),
          user_id: info.userId,
          user_name: info.applicantName,
          user_institution: info.applicantOrg,
          user_email: info.applicantEmail ?? null,
          user_phone: info.applicantPhone ?? null,
          resource_id: info.resourceId,
          resource_name: info.resourceName,
          purpose: info.purpose,
          use_scenario: info.useScenario ?? null,
          resource_detail: info.resourceDetail ?? null,
          applicant_ip: info.applicantIp ?? null,
          attachment_path: info.attachmentPath ?? null,
        },
      ).catch(() => {});
    }
  } catch (err) {
    next(err);
  }
});

/** POST /api/admin/access-requests/:id/main-reject — 主中心驳回申请 */
adminRouter.post('/access-requests/:id/main-reject', async (req, res, next) => {
  try {
    const { actorId = 'admin', actorName = '管理员', reason } = req.body;
    const result = await adminMainReject(Number(req.params.id), actorId, actorName, reason || null);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/** POST /api/admin/access-requests/:id/cancel */
adminRouter.post('/access-requests/:id/cancel', async (req, res, next) => {
  try {
    const { actorId = 'admin', actorName = '管理员', reason } = req.body;
    const result = await adminCancelRequest(Number(req.params.id), actorId, actorName, reason || null);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});
