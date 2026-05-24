import express from 'express';
import {
  createAccessRequest,
  getUserRequestById,
  listUserRequests,
  resolveSubcenter,
  getSubcenter,
} from '../repositories/accessRequestRepository.js';
import { httpDispatch } from '../services/dispatchService.js';

export const accessRequestsRouter = express.Router();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress ?? '127.0.0.1';
}

/** POST /api/access-requests — submit new request */
accessRequestsRouter.post('/', async (req, res, next) => {
  try {
    const {
      userId, applicantName, applicantOrg, applicantEmail, applicantPhone,
      resourceId, resourceType, resourceName, resourceDetail, centerCode, centerName, subcenterId,
      purpose, useScenario,
      attachmentPath, attachmentId,
    } = req.body;

    if (!userId || !applicantName || !applicantOrg || !resourceId || !resourceType || !resourceName || !purpose) {
      res.status(400).json({ error: '缺少必填字段' });
      return;
    }

    const resolvedSubcenterId = await resolveSubcenter(resourceType, resourceId, centerCode, {
      centerName,
      subcenterId,
    });

    const result = await createAccessRequest({
      userId,
      applicantName,
      applicantOrg,
      applicantEmail: applicantEmail || null,
      applicantPhone: applicantPhone || null,
      applicantIp: getClientIp(req),
      resourceId,
      resourceType,
      resourceName,
      resourceDetail: resourceDetail || null,
      subcenterId: resolvedSubcenterId,
      purpose,
      useScenario: useScenario || null,
      attachmentPath: attachmentPath || null,
      attachmentId: attachmentId || null,
    });

    res.status(201).json({
      ...result,
      subcenterId: resolvedSubcenterId,
      status: resolvedSubcenterId ? 'pending_subcenter' : 'submitted',
    });

    // Fire-and-forget dispatch to subcenter
    if (resolvedSubcenterId && result.requestNo) {
      const sc = await getSubcenter(resolvedSubcenterId);
      const clientIp = getClientIp(req);
      if (sc?.has_own_system && sc.api_endpoint) {
        httpDispatch(
          result.requestId,
          resolvedSubcenterId,
          sc.api_endpoint,
          sc.api_key,
          {
            main_request_no: result.requestNo,
            main_request_id: String(result.requestId),
            user_id: userId,
            user_name: applicantName,
            user_institution: applicantOrg,
            user_email: applicantEmail || null,
            user_phone: applicantPhone || null,
            resource_id: resourceId,
            resource_name: resourceName,
            purpose,
            use_scenario: useScenario || null,
            resource_detail: resourceDetail || null,
            applicant_ip: clientIp,
            attachment_path: attachmentPath || null,
          },
        ).catch(() => {});
      }
    }
  } catch (error) {
    next(error);
  }
});

/** GET /api/access-requests?userId=xxx — list user's requests */
accessRequestsRouter.get('/', async (req, res, next) => {
  try {
    const { userId, limit, offset } = req.query;
    if (!userId) {
      res.status(400).json({ error: '缺少 userId 参数' });
      return;
    }
    const result = await listUserRequests(userId, {
      limit: Number(limit) || 20,
      offset: Number(offset) || 0,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

/** GET /api/access-requests/:id?userId=xxx — get single request */
accessRequestsRouter.get('/:id', async (req, res, next) => {
  try {
    const { userId } = req.query;
    if (!userId) {
      res.status(400).json({ error: '缺少 userId 参数' });
      return;
    }
    const req_ = await getUserRequestById(Number(req.params.id), userId);
    if (!req_) {
      res.status(404).json({ error: '申请不存在' });
      return;
    }
    res.json(req_);
  } catch (error) {
    next(error);
  }
});
