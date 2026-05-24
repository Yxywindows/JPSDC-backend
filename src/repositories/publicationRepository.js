import { pool } from '../db/pool.js';

function generateTicketNo() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  return `PUB-${date}-${rand}`;
}

function rowToTicket(row) {
  if (!row) return null;
  return {
    id:                   Number(row.id),
    ticketNo:             row.ticket_no,
    submitterId:          row.submitter_id,
    submitterName:        row.submitter_name,
    resourceType:         row.resource_type,
    resourceId:           row.resource_id,
    resourceName:         row.resource_name,
    resourceMetadata:     row.resource_metadata ?? {},
    status:               row.status,
    subcenterId:          row.subcenter_id,
    subcenterName:        row.subcenter_name ?? null,
    assignedReviewerId:   row.assigned_reviewer_id,
    assignedReviewerName: row.assigned_reviewer_name ?? null,
    assignedById:         row.assigned_by_id,
    assignedAt:           row.assigned_at,
    reviewStartedAt:      row.review_started_at,
    reviewNote:           row.review_note,
    reviewedAt:           row.reviewed_at,
    revisionCount:        row.revision_count,
    assignNote:           row.assign_note,
    submittedAt:          row.submitted_at ?? row.created_at,
    publishedAt:          row.published_at,
    createdAt:            row.created_at,
    updatedAt:            row.updated_at,
  };
}

function rowToLog(row) {
  return {
    id:           Number(row.id),
    ticketId:     Number(row.ticket_id),
    actorId:      row.actor_id,
    actorRole:    row.actor_role,
    actorName:    row.actor_name,
    action:       row.action,
    fromStatus:   row.from_status,
    toStatus:     row.to_status,
    note:         row.note,
    metadataSnap: row.metadata_snap,
    actedAt:      row.acted_at,
  };
}

function rowToMail(row) {
  return {
    id:             Number(row.id),
    ticketId:       Number(row.ticket_id),
    mailType:       row.mail_type,
    senderRole:     row.sender_role,
    recipientEmail: row.recipient_email,
    recipientName:  row.recipient_name,
    subject:        row.subject,
    body:           row.body,
    isMock:         row.is_mock,
    sentAt:         row.sent_at,
  };
}

export async function createTicket({ submitterId, submitterName, resourceType, resourceId, resourceName, resourceMetadata }) {
  const ticketNo = generateTicketNo();
  const { rows } = await pool.query(
    `INSERT INTO publication_tickets
       (ticket_no, submitter_id, submitter_name, resource_type, resource_id, resource_name, resource_metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [ticketNo, submitterId, submitterName, resourceType ?? 'kxsj', resourceId ?? null,
     resourceName, JSON.stringify(resourceMetadata ?? {})]
  );
  const ticket = rowToTicket(rows[0]);
  await _insertLog({
    ticketId:   ticket.id,
    actorId:    submitterId,
    actorRole:  'submitter',
    actorName:  submitterName,
    action:     'submit',
    fromStatus: null,
    toStatus:   'center_pending_assign',
    note:       null,
    metadataSnap: null,
  });
  return ticket;
}

export async function listTickets({ status, subcenterId, submitterId, resourceName, limit = 20, offset = 0 } = {}) {
  const conditions = [];
  const params = [];

  if (status) {
    params.push(status);
    conditions.push(`pt.status = $${params.length}`);
  }
  if (subcenterId) {
    params.push(subcenterId);
    conditions.push(`pt.subcenter_id = $${params.length}`);
  }
  if (submitterId) {
    params.push(submitterId);
    conditions.push(`pt.submitter_id = $${params.length}`);
  }
  if (resourceName) {
    params.push(`%${resourceName}%`);
    conditions.push(`pt.resource_name ILIKE $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countParams = [...params];
  params.push(limit, offset);

  const { rows } = await pool.query(
    `SELECT pt.*,
            sc.name       AS subcenter_name,
            u.nickname    AS assigned_reviewer_name
     FROM   publication_tickets pt
     LEFT JOIN subcenters sc ON sc.id = pt.subcenter_id
     LEFT JOIN users      u  ON u.id  = pt.assigned_reviewer_id
     ${where}
     ORDER BY pt.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  const { rows: countRows } = await pool.query(
    `SELECT COUNT(*) AS total FROM publication_tickets pt ${where}`,
    countParams
  );
  return {
    total: Number(countRows[0].total),
    items: rows.map(rowToTicket),
  };
}

export async function getTicketById(id, { withLogs = false, withMails = false } = {}) {
  const { rows } = await pool.query(
    `SELECT pt.*,
            sc.name    AS subcenter_name,
            u.nickname AS assigned_reviewer_name
     FROM   publication_tickets pt
     LEFT JOIN subcenters sc ON sc.id = pt.subcenter_id
     LEFT JOIN users      u  ON u.id  = pt.assigned_reviewer_id
     WHERE  pt.id = $1`,
    [id]
  );
  if (!rows[0]) return null;
  const ticket = rowToTicket(rows[0]);

  if (withLogs) {
    const { rows: lr } = await pool.query(
      `SELECT * FROM publication_ticket_logs WHERE ticket_id = $1 ORDER BY acted_at ASC`,
      [id]
    );
    ticket.logs = lr.map(rowToLog);
  }
  if (withMails) {
    const { rows: mr } = await pool.query(
      `SELECT * FROM publication_mail_contacts WHERE ticket_id = $1 ORDER BY sent_at ASC`,
      [id]
    );
    ticket.mailContacts = mr.map(rowToMail);
  }
  return ticket;
}

export async function getTicketByNo(ticketNo) {
  const { rows } = await pool.query(
    `SELECT * FROM publication_tickets WHERE ticket_no = $1`,
    [ticketNo]
  );
  return rowToTicket(rows[0] ?? null);
}

export async function assignTicket(id, { subcenterId, assignedReviewerId, assignedById, assignedByName, assignNote }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status               = 'assigned_to_subcenter',
          subcenter_id         = $2,
          assigned_reviewer_id = $3,
          assigned_by_id       = $4,
          assign_note          = $5,
          assigned_at          = now(),
          updated_at           = now()
     WHERE id = $1 AND status = 'center_pending_assign'
     RETURNING *`,
    [id, subcenterId, assignedReviewerId ?? null, assignedById, assignNote ?? null]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId: assignedById, actorRole: 'center_admin', actorName: assignedByName,
    action: 'assign', fromStatus: 'center_pending_assign', toStatus: 'assigned_to_subcenter',
    note: null, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function markSubcenterReviewing(id, { actorId, actorName }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status           = 'subcenter_reviewing',
          review_started_at = now(),
          updated_at       = now()
     WHERE id = $1 AND status = 'assigned_to_subcenter'
     RETURNING *`,
    [id]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId, actorRole: 'subcenter_admin', actorName,
    action: 'start_review', fromStatus: 'assigned_to_subcenter', toStatus: 'subcenter_reviewing',
    note: null, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function approveTicket(id, { actorId, actorName, note }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status      = 'approved',
          review_note = $2,
          reviewed_at = now(),
          updated_at  = now()
     WHERE id = $1 AND status = 'subcenter_reviewing'
     RETURNING *`,
    [id, note ?? null]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId, actorRole: 'subcenter_admin', actorName,
    action: 'approve', fromStatus: 'subcenter_reviewing', toStatus: 'approved',
    note, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function rejectTicket(id, { actorId, actorName, note }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status      = 'rejected',
          review_note = $2,
          reviewed_at = now(),
          updated_at  = now()
     WHERE id = $1 AND status = 'subcenter_reviewing'
     RETURNING *`,
    [id, note]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId, actorRole: 'subcenter_admin', actorName,
    action: 'reject', fromStatus: 'subcenter_reviewing', toStatus: 'rejected',
    note, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function returnForRevision(id, { actorId, actorName, note }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status         = 'returned_for_revision',
          review_note    = $2,
          reviewed_at    = now(),
          revision_count = revision_count + 1,
          updated_at     = now()
     WHERE id = $1 AND status = 'subcenter_reviewing'
     RETURNING *`,
    [id, note]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId, actorRole: 'subcenter_admin', actorName,
    action: 'return_revision', fromStatus: 'subcenter_reviewing', toStatus: 'returned_for_revision',
    note, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function resubmitTicket(id, { submitterId, submitterName, resourceMetadata }) {
  const existing = await getTicketById(id);
  if (!existing) return null;
  if (existing.submitterId !== submitterId) return null;
  if (existing.status !== 'returned_for_revision') return null;

  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status            = 'center_pending_assign',
          resource_metadata = $2,
          review_note       = NULL,
          updated_at        = now()
     WHERE id = $1
     RETURNING *`,
    [id, JSON.stringify(resourceMetadata)]
  );
  await _insertLog({
    ticketId: id, actorId: submitterId, actorRole: 'submitter', actorName: submitterName,
    action: 'resubmit', fromStatus: 'returned_for_revision', toStatus: 'center_pending_assign',
    note: null, metadataSnap: existing.resourceMetadata,
  });
  return rowToTicket(rows[0]);
}

export async function withdrawTicket(id, { submitterId, submitterName }) {
  const { rows: before } = await pool.query(
    `SELECT status FROM publication_tickets WHERE id = $1 AND submitter_id = $2`,
    [id, submitterId]
  );
  if (!before[0]) return null;
  const prevStatus = before[0].status;

  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status     = 'withdrawn',
          updated_at = now()
     WHERE id = $1
       AND submitter_id = $2
       AND status NOT IN ('rejected', 'published', 'withdrawn')
     RETURNING *`,
    [id, submitterId]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId: submitterId, actorRole: 'submitter', actorName: submitterName,
    action: 'withdraw', fromStatus: prevStatus, toStatus: 'withdrawn',
    note: null, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function publishTicket(id, { adminId, adminName }) {
  const { rows } = await pool.query(
    `UPDATE publication_tickets
     SET  status       = 'published',
          published_at = now(),
          updated_at   = now()
     WHERE id = $1 AND status = 'approved'
     RETURNING *`,
    [id]
  );
  if (!rows[0]) return null;
  await _insertLog({
    ticketId: id, actorId: adminId, actorRole: 'center_admin', actorName: adminName,
    action: 'publish', fromStatus: 'approved', toStatus: 'published',
    note: null, metadataSnap: null,
  });
  return rowToTicket(rows[0]);
}

export async function handleSubcenterCallback({ ticketNo, action, reviewerNote }) {
  const ticket = await getTicketByNo(ticketNo);
  if (!ticket) return null;

  const ctx = { actorId: null, actorName: '分中心系统', note: reviewerNote ?? null };
  if (action === 'start_review') return markSubcenterReviewing(ticket.id, ctx);
  if (action === 'approve')      return approveTicket(ticket.id, ctx);
  if (action === 'reject')       return rejectTicket(ticket.id, ctx);
  if (action === 'return')       return returnForRevision(ticket.id, ctx);
  return null;
}

export async function insertMailContact({ ticketId, mailType, senderId, senderRole, recipientEmail, recipientName, subject, body }) {
  await pool.query(
    `INSERT INTO publication_mail_contacts
       (ticket_id, mail_type, sender_id, sender_role, recipient_email, recipient_name, subject, body)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [ticketId, mailType, senderId ?? null, senderRole ?? null,
     recipientEmail, recipientName ?? null, subject, body]
  );
}

export async function getStats() {
  const [{ rows: byStatusRows }, { rows: byScRows }, { rows: recentRows }, { rows: totalRows }] =
    await Promise.all([
      pool.query(`SELECT status, COUNT(*) AS cnt FROM publication_tickets GROUP BY status`),
      pool.query(
        `SELECT pt.subcenter_id, sc.name AS subcenter_name, COUNT(*) AS cnt
         FROM   publication_tickets pt
         JOIN   subcenters sc ON sc.id = pt.subcenter_id
         WHERE  pt.subcenter_id IS NOT NULL
         GROUP BY pt.subcenter_id, sc.name`
      ),
      pool.query(`SELECT COUNT(*) AS cnt FROM publication_tickets WHERE created_at >= now() - INTERVAL '7 days'`),
      pool.query(`SELECT COUNT(*) AS cnt FROM publication_tickets`),
    ]);

  const publishedRow = byStatusRows.find(r => r.status === 'published');
  return {
    total:          Number(totalRows[0].cnt),
    byStatus:       Object.fromEntries(byStatusRows.map(r => [r.status, Number(r.cnt)])),
    bySubcenter:    byScRows.map(r => ({ subcenterId: r.subcenter_id, subcenterName: r.subcenter_name, count: Number(r.cnt) })),
    recentCount7d:  Number(recentRows[0].cnt),
    publishedCount: publishedRow ? Number(publishedRow.cnt) : 0,
  };
}

export async function getAdminStats() {
  const [
    { rows: byStatusRows },
    { rows: byScRows },
    { rows: byAdminRows },
    { rows: recentRows },
    { rows: totalRows },
  ] = await Promise.all([
    pool.query(`SELECT status, COUNT(*) AS cnt FROM publication_tickets GROUP BY status`),
    pool.query(
      `SELECT pt.subcenter_id,
              sc.name AS subcenter_name,
              COUNT(*)                                             AS total,
              COUNT(*) FILTER (WHERE pt.status = 'published')     AS published,
              COUNT(*) FILTER (WHERE pt.status = 'approved')      AS approved,
              COUNT(*) FILTER (WHERE pt.status = 'rejected')      AS rejected,
              COUNT(*) FILTER (WHERE pt.status IN (
                'assigned_to_subcenter','subcenter_reviewing','returned_for_revision'
              ))                                                   AS in_progress
       FROM   publication_tickets pt
       JOIN   subcenters sc ON sc.id = pt.subcenter_id
       WHERE  pt.subcenter_id IS NOT NULL
       GROUP BY pt.subcenter_id, sc.name
       ORDER BY total DESC`
    ),
    pool.query(
      `SELECT pt.assigned_reviewer_id AS admin_id,
              u.nickname              AS admin_name,
              COUNT(*)                                             AS total,
              COUNT(*) FILTER (WHERE pt.status = 'approved')      AS approved,
              COUNT(*) FILTER (WHERE pt.status = 'rejected')      AS rejected,
              COUNT(*) FILTER (WHERE pt.status = 'published')     AS published
       FROM   publication_tickets pt
       JOIN   users u ON u.id = pt.assigned_reviewer_id
       WHERE  pt.assigned_reviewer_id IS NOT NULL
       GROUP BY pt.assigned_reviewer_id, u.nickname
       ORDER BY total DESC`
    ),
    pool.query(`SELECT COUNT(*) AS cnt FROM publication_tickets WHERE created_at >= now() - INTERVAL '7 days'`),
    pool.query(`SELECT COUNT(*) AS cnt FROM publication_tickets`),
  ]);

  const byStatus = Object.fromEntries(byStatusRows.map(r => [r.status, Number(r.cnt)]));
  return {
    total:           Number(totalRows[0].cnt),
    pendingAssign:   byStatus['center_pending_assign']  ?? 0,
    assigned:        byStatus['assigned_to_subcenter']  ?? 0,
    reviewing:       byStatus['subcenter_reviewing']    ?? 0,
    returned:        byStatus['returned_for_revision']  ?? 0,
    approved:        byStatus['approved']               ?? 0,
    rejected:        byStatus['rejected']               ?? 0,
    published:       byStatus['published']              ?? 0,
    withdrawn:       byStatus['withdrawn']              ?? 0,
    byStatus,
    bySubcenter: byScRows.map(r => ({
      subcenterId:   r.subcenter_id,
      subcenterName: r.subcenter_name,
      total:         Number(r.total),
      published:     Number(r.published),
      approved:      Number(r.approved),
      rejected:      Number(r.rejected),
      inProgress:    Number(r.in_progress),
    })),
    byAdmin: byAdminRows.map(r => ({
      adminId:   r.admin_id,
      adminName: r.admin_name,
      total:     Number(r.total),
      approved:  Number(r.approved),
      rejected:  Number(r.rejected),
      published: Number(r.published),
    })),
    recentCount7d: Number(recentRows[0].cnt),
  };
}

async function _insertLog({ ticketId, actorId, actorRole, actorName, action, fromStatus, toStatus, note, metadataSnap }) {
  await pool.query(
    `INSERT INTO publication_ticket_logs
       (ticket_id, actor_id, actor_role, actor_name, action, from_status, to_status, note, metadata_snap)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ticketId, actorId ?? null, actorRole, actorName ?? null, action,
     fromStatus ?? null, toStatus ?? null, note ?? null,
     metadataSnap ? JSON.stringify(metadataSnap) : null]
  );
}
