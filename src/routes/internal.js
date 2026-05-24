import express from 'express';
import { pool } from '../db/pool.js';
import { config } from '../config.js';
import {
  sendApprovalNotification,
  sendRejectNotification,
} from '../services/notificationService.js';
import { handleSubcenterCallback } from '../repositories/publicationRepository.js';
import { sendMockMail } from '../services/publicationMailService.js';

export const internalRouter = express.Router();

const SUBCENTER_API_KEY = config.subCenterApiKey ?? 'geo-spatial-internal-key-2026';

function requireSubcenterKey(req, res, next) {
  const key = req.headers['x-api-key'];
  if (key === SUBCENTER_API_KEY) { next(); return; }
  res.status(401).json({ error: 'unauthorized' });
}

internalRouter.use(requireSubcenterKey);

/**
 * POST /api/internal/subcenter-callback
 * Receives approval / rejection result from a subcenter.
 * Body: { main_request_no, action: 'approve'|'reject', download_url, allowed_ips,
 *         reviewer_note, rejection_reason, download_token, token_expires_at }
 */
internalRouter.post('/subcenter-callback', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const {
      main_request_no, action,
      download_url, download_token, token_expires_at,
      allowed_ips, reviewer_note, rejection_reason,
    } = req.body;

    if (!main_request_no || !action) {
      res.status(400).json({ error: 'missing main_request_no or action' });
      return;
    }

    // Fetch full request data needed for notifications
    const { rows: found } = await client.query(
      `SELECT id, status, request_no, user_id,
              applicant_name, applicant_email, applicant_phone,
              resource_name, created_at
       FROM access_requests WHERE request_no = $1`,
      [main_request_no],
    );
    if (found.length === 0) {
      res.status(404).json({ error: `request ${main_request_no} not found` });
      return;
    }
    const ar = found[0];
    const reqId = ar.id;

    // Variables to capture for post-commit notification
    let notifData = null;

    await client.query('BEGIN');

    if (action === 'approve') {
      // Auto-bind applicant IP if subcenter didn't specify allowed_ips
      let ips = Array.isArray(allowed_ips) ? allowed_ips : (allowed_ips ? [allowed_ips] : null);
      if (!ips) {
        const { rows: arRows } = await client.query(
          `SELECT host(applicant_ip) AS ip_str FROM access_requests WHERE id = $1`,
          [reqId],
        );
        const applicantIp = arRows[0]?.ip_str;
        if (applicantIp) ips = [applicantIp];
      }

      // Auto-generate token and main-center download URL if subcenter didn't provide them
      let finalToken = download_token ?? null;
      let finalUrl = download_url ?? null;
      if (!finalToken) {
        finalToken = `tok-main-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      }
      if (!finalUrl) {
        finalUrl = `http://localhost:3001/api/download/${finalToken}`;
      }

      await client.query(
        `UPDATE access_requests
         SET status = 'subcenter_approved',
             subcenter_reviewer = 'subcenter_admin',
             subcenter_reviewed_at = now(),
             subcenter_review_note = $1,
             download_url = $2,
             download_token = $3,
             download_token_expires_at = $4,
             allowed_ips = $5,
             updated_at = now()
         WHERE id = $6`,
        [reviewer_note ?? null, finalUrl, finalToken, token_expires_at ?? null, ips, reqId],
      );
      await client.query(
        `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
         VALUES ($1, 'subcenter_system', 'subcenter_admin', '分中心管理员', 'subcenter_approve', $2, now())`,
        [reqId, reviewer_note ?? null],
      );

      notifData = {
        type: 'approve',
        downloadUrl: finalUrl,
        allowedIps: ips,
        tokenExpiresAt: token_expires_at ?? null,
      };
    } else if (action === 'reject') {
      await client.query(
        `UPDATE access_requests
         SET status = 'subcenter_rejected',
             subcenter_reviewer = 'subcenter_admin',
             subcenter_reviewed_at = now(),
             subcenter_review_note = $1,
             rejection_reason = $2,
             updated_at = now()
         WHERE id = $3`,
        [reviewer_note ?? rejection_reason ?? null, rejection_reason ?? reviewer_note ?? null, reqId],
      );
      await client.query(
        `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
         VALUES ($1, 'subcenter_system', 'subcenter_admin', '分中心管理员', 'subcenter_reject', $2, now())`,
        [reqId, rejection_reason ?? reviewer_note ?? null],
      );

      notifData = {
        type: 'reject',
        rejectionReason: rejection_reason ?? reviewer_note ?? null,
      };
    }

    // Update dispatch_records status
    await client.query(
      `UPDATE dispatch_records SET status = 'success', dispatched_at = now()
       WHERE request_id = $1 AND status IN ('pending', 'failed')`,
      [reqId],
    );

    await client.query('COMMIT');
    res.json({ ok: true });

    // Fire-and-forget mock notifications after response is sent
    if (notifData && (ar.applicant_email || ar.applicant_phone)) {
      const base = {
        userId: ar.user_id,
        recipientName: ar.applicant_name,
        email: ar.applicant_email ?? null,
        phone: ar.applicant_phone ?? null,
        requestId: reqId,
        requestNo: ar.request_no,
        resourceName: ar.resource_name,
        createdAt: ar.created_at,
      };

      if (notifData.type === 'approve') {
        sendApprovalNotification({
          ...base,
          downloadUrl: notifData.downloadUrl,
          allowedIps: notifData.allowedIps,
          approvedAt: new Date(),
          tokenExpiresAt: notifData.tokenExpiresAt,
        }).catch((err) => console.warn('[notification] approve notification failed:', err));
      } else if (notifData.type === 'reject') {
        sendRejectNotification({
          ...base,
          rejectionReason: notifData.rejectionReason,
          rejectedAt: new Date(),
        }).catch((err) => console.warn('[notification] reject notification failed:', err));
      }
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

/**
 * POST /api/internal/receive-dispatch
 * Receives a dispatched request from the main center (used by subcenters).
 */
internalRouter.post('/receive-dispatch', async (req, res) => {
  console.log('[receive-dispatch] received:', req.body?.main_request_no);
  res.json({ ok: true, received: true });
});

/**
 * POST /api/internal/publication-callback
 * Receives publication review result from a subcenter.
 * Body: { main_ticket_no, action: 'start_review'|'approve'|'reject'|'return', reviewer_note }
 */
internalRouter.post('/publication-callback', async (req, res, next) => {
  try {
    const { main_ticket_no, action, reviewer_note } = req.body;
    if (!main_ticket_no || !action) {
      res.status(400).json({ error: 'missing main_ticket_no or action' });
      return;
    }

    const updated = await handleSubcenterCallback({
      ticketNo:     main_ticket_no,
      action,
      reviewerNote: reviewer_note ?? null,
    });

    if (!updated) {
      res.status(404).json({ error: `ticket ${main_ticket_no} not found or action invalid` });
      return;
    }

    res.json({ ok: true, status: updated.status });

    // Fire-and-forget mock notifications
    const email = updated.resourceMetadata?.submitterEmail;
    if (email) {
      const mailMap = {
        approve: 'approved_notify',
        reject:  'rejected_notify',
        return:  'revision_request',
        start_review: 'review_started_notify',
      };
      const mailType = mailMap[action];
      if (mailType) {
        sendMockMail(mailType, updated, {
          recipientEmail: email,
          recipientName:  updated.submitterName,
          senderRole:     'system',
        }).catch(() => {});
      }
    }
  } catch (err) {
    next(err);
  }
});
