import express from 'express';
import { pool } from '../db/pool.js';

export const adminNotificationsRouter = express.Router();

/** GET /api/admin/notifications */
adminNotificationsRouter.get('/', async (req, res, next) => {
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
