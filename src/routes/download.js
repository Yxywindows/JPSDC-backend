import express from 'express';
import { pool } from '../db/pool.js';

export const downloadRouter = express.Router();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return forwarded.split(',')[0].trim();
  const raw = req.socket?.remoteAddress ?? '127.0.0.1';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

function normalizeIp(ip) {
  if (!ip) return '';
  const s = String(ip).trim();
  return s.startsWith('::ffff:') ? s.slice(7) : s;
}

/**
 * GET /api/download/:token?userId=xxx
 *
 * IP 校验逻辑：
 *   - allowed_ips 为空时不校验 IP（公开令牌）
 *   - 管理员（role='admin'）绕过 IP 校验
 *   - 其他用户必须满足：host(client_ip) ∈ allowed_ips
 */
downloadRouter.get('/:token', async (req, res, next) => {
  const { token } = req.params;
  const userId = req.query.userId?.trim() || null;
  const clientIp = getClientIp(req);

  try {
    // 1. 查询令牌
    const { rows } = await pool.query(
      `SELECT ar.id, ar.request_no, ar.user_id, ar.applicant_name,
              ar.resource_name, ar.resource_id, ar.resource_type, ar.status,
              ar.download_token, ar.download_token_expires_at,
              ar.download_count, ar.max_downloads,
              ar.allowed_ips
       FROM access_requests ar
       WHERE ar.download_token = $1`,
      [token],
    );

    if (rows.length === 0) {
      res.status(404).json({ error: '下载令牌无效或不存在' });
      return;
    }

    const ar = rows[0];

    // 2. 校验申请状态
    if (!['subcenter_approved', 'downloaded'].includes(ar.status)) {
      res.status(403).json({ error: '该申请尚未通过审批，无法下载' });
      return;
    }

    // 3. 校验令牌有效期
    if (ar.download_token_expires_at && new Date(ar.download_token_expires_at) < new Date()) {
      res.status(403).json({ error: '下载令牌已过期，请联系分中心重新颁发' });
      return;
    }

    // 4. 校验下载次数
    if (ar.download_count >= ar.max_downloads) {
      res.status(403).json({ error: `已达最大下载次数（${ar.max_downloads} 次），无法继续下载` });
      return;
    }

    // 5. 校验用户身份
    let isAdmin = false;
    if (userId) {
      const { rows: userRows } = await pool.query(
        `SELECT role FROM users WHERE id = $1 AND status = 'active'`,
        [userId],
      );
      if (userRows.length === 0) {
        res.status(403).json({ error: '用户不存在或账号已停用' });
        return;
      }
      isAdmin = userRows[0].role === 'admin';
      if (!isAdmin && ar.user_id !== userId) {
        res.status(403).json({ error: '您无权下载该数据（非本申请人）' });
        return;
      }
    }

    // 6. IP 校验（管理员豁免）
    const allowedIps = Array.isArray(ar.allowed_ips) ? ar.allowed_ips.map(normalizeIp).filter(Boolean) : [];
    if (!isAdmin && allowedIps.length > 0) {
      const normalizedClient = normalizeIp(clientIp);
      if (!allowedIps.includes(normalizedClient)) {
        res.status(403).json({
          error: '当前 IP 不在授权范围内',
          detail: `请求来源 IP：${normalizedClient}，授权 IP：${allowedIps.join('，')}`,
          clientIp: normalizedClient,
          allowedIps,
        });
        return;
      }
    }

    // 7. 更新下载计数 + 写入审批记录
    const newCount = ar.download_count + 1;
    await pool.query(
      `UPDATE access_requests
       SET download_count = $1,
           status = 'downloaded',
           updated_at = now()
       WHERE id = $2`,
      [newCount, ar.id],
    );

    await pool.query(
      `INSERT INTO approval_records
         (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'user', $3, 'download', $4, now())`,
      [ar.id, userId ?? ar.user_id, ar.applicant_name,
       `下载成功，IP：${clientIp}，第 ${newCount} 次（共 ${ar.max_downloads} 次）`],
    );

    await pool.query(
      `INSERT INTO operation_logs
         (actor_id, actor_role, actor_name, module, action, target_type, target_id, detail, ip)
       VALUES ($1, 'user', $2, 'access_request', 'download', 'access_request', $3, $4::jsonb, $5::inet)`,
      [userId ?? ar.user_id, ar.applicant_name, String(ar.id),
       JSON.stringify({ requestNo: ar.request_no, downloadCount: newCount }),
       clientIp],
    ).catch(() => {});

    // 8. 返回模拟下载信息
    res.json({
      ok: true,
      message: '下载验证通过',
      file: {
        name: `${ar.resource_name}.zip`,
        size: 2097152,
        resourceId: ar.resource_id,
        resourceType: ar.resource_type,
        requestNo: ar.request_no,
      },
      downloadCount: newCount,
      maxDownloads: ar.max_downloads,
      clientIp,
      note: '这是演示系统，实际数据文件由分中心提供。',
    });
  } catch (err) {
    next(err);
  }
});
