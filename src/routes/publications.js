import express from 'express';
import {
  createTicket,
  listTickets,
  getTicketById,
  resubmitTicket,
  withdrawTicket,
  getStats,
} from '../repositories/publicationRepository.js';
import { sendMockMail } from '../services/publicationMailService.js';

export const publicationsRouter = express.Router();

/** 从请求中提取 userId（与 access-requests 保持相同约定：body 或 query） */
function extractUserId(req) {
  return req.body?.userId ?? req.query?.userId ?? null;
}

// ----------------------------------------------------------
// POST /api/publications — 提交发布申请
// ----------------------------------------------------------
publicationsRouter.post('/', async (req, res, next) => {
  try {
    const {
      userId,
      submitterName,
      submitterEmail,
      datasetId,
      dataTitle,
      dataDescription,
      disciplineField,
      keywords,
      resourceType,
    } = req.body;

    if (!userId || !submitterName || !dataTitle) {
      res.status(400).json({ error: '缺少必填字段：userId、submitterName、dataTitle' });
      return;
    }

    const resourceMetadata = {
      abstract:        dataDescription  ?? null,
      subjects:        disciplineField  ? [disciplineField] : [],
      keywords:        Array.isArray(keywords)
                         ? keywords
                         : (typeof keywords === 'string' ? keywords.split(',').map(k => k.trim()).filter(Boolean) : []),
      submitterEmail:  submitterEmail   ?? null,
    };

    const ticket = await createTicket({
      submitterId:      userId,
      submitterName,
      resourceType:     resourceType ?? 'kxsj',
      resourceId:       datasetId    ?? null,
      resourceName:     dataTitle,
      resourceMetadata,
    });

    // Mock 邮件：提交确认
    if (submitterEmail) {
      sendMockMail('submission_confirm', ticket, {
        recipientEmail: submitterEmail,
        recipientName:  submitterName,
      }).catch(() => {});
    }

    res.status(201).json(ticket);
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------
// GET /api/publications — 我的工单列表
// ----------------------------------------------------------
publicationsRouter.get('/', async (req, res, next) => {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      res.status(400).json({ error: '缺少 userId 参数' });
      return;
    }
    const { status, limit, offset } = req.query;
    const result = await listTickets({
      submitterId: userId,
      status:      status   || undefined,
      limit:       Number(limit)  || 20,
      offset:      Number(offset) || 0,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------
// GET /api/publications/stats — 我的个人统计
// ----------------------------------------------------------
publicationsRouter.get('/stats', async (req, res, next) => {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      res.status(400).json({ error: '缺少 userId 参数' });
      return;
    }
    const all = await listTickets({ submitterId: userId, limit: 9999, offset: 0 });
    const byStatus = {};
    for (const t of all.items) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
    }
    res.json({
      total:          all.total,
      byStatus,
      publishedCount: byStatus['published']              ?? 0,
      pendingCount:   (byStatus['center_pending_assign'] ?? 0)
                    + (byStatus['assigned_to_subcenter'] ?? 0)
                    + (byStatus['subcenter_reviewing']   ?? 0),
      returnedCount:  byStatus['returned_for_revision']  ?? 0,
      rejectedCount:  byStatus['rejected']               ?? 0,
    });
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------
// GET /api/publications/:id — 我的工单详情
// ----------------------------------------------------------
publicationsRouter.get('/:id', async (req, res, next) => {
  try {
    const userId = extractUserId(req);
    if (!userId) {
      res.status(400).json({ error: '缺少 userId 参数' });
      return;
    }
    const ticket = await getTicketById(Number(req.params.id), { withLogs: true });
    if (!ticket) {
      res.status(404).json({ error: '工单不存在' });
      return;
    }
    if (ticket.submitterId !== userId) {
      res.status(403).json({ error: '无权查看该工单' });
      return;
    }
    res.json(ticket);
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------
// POST /api/publications/:id/resubmit — 修改后重新提交
// ----------------------------------------------------------
publicationsRouter.post('/:id/resubmit', async (req, res, next) => {
  try {
    const {
      userId, submitterName,
      dataDescription, disciplineField, keywords, submitterEmail,
    } = req.body;

    if (!userId) {
      res.status(400).json({ error: '缺少 userId' });
      return;
    }

    const existing = await getTicketById(Number(req.params.id));
    if (!existing) {
      res.status(404).json({ error: '工单不存在' });
      return;
    }
    if (existing.submitterId !== userId) {
      res.status(403).json({ error: '无权操作该工单' });
      return;
    }
    if (existing.status !== 'returned_for_revision') {
      res.status(409).json({ error: `当前状态（${existing.status}）不允许重新提交` });
      return;
    }

    const newMetadata = {
      ...existing.resourceMetadata,
      abstract:       dataDescription ?? existing.resourceMetadata.abstract,
      subjects:       disciplineField ? [disciplineField] : existing.resourceMetadata.subjects,
      keywords:       Array.isArray(keywords)
                        ? keywords
                        : (typeof keywords === 'string'
                            ? keywords.split(',').map(k => k.trim()).filter(Boolean)
                            : existing.resourceMetadata.keywords),
      submitterEmail: submitterEmail  ?? existing.resourceMetadata.submitterEmail,
    };

    const updated = await resubmitTicket(Number(req.params.id), {
      submitterId:      userId,
      submitterName:    submitterName ?? existing.submitterName,
      resourceMetadata: newMetadata,
    });

    if (!updated) {
      res.status(409).json({ error: '重新提交失败，请刷新后重试' });
      return;
    }

    const email = submitterEmail ?? existing.resourceMetadata?.submitterEmail;
    if (email) {
      sendMockMail('submission_confirm', updated, {
        recipientEmail: email,
        recipientName:  updated.submitterName,
      }).catch(() => {});
    }

    res.json(updated);
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------
// POST /api/publications/:id/withdraw — 撤回申请
// ----------------------------------------------------------
publicationsRouter.post('/:id/withdraw', async (req, res, next) => {
  try {
    const { userId, submitterName } = req.body;
    if (!userId) {
      res.status(400).json({ error: '缺少 userId' });
      return;
    }
    const updated = await withdrawTicket(Number(req.params.id), {
      submitterId:   userId,
      submitterName: submitterName ?? '用户',
    });
    if (!updated) {
      res.status(409).json({ error: '工单不存在或当前状态不允许撤回' });
      return;
    }
    res.json(updated);
  } catch (error) {
    next(error);
  }
});
