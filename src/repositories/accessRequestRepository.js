import { pool } from '../db/pool.js';

function generateRequestNo() {
  const now = new Date();
  const date = now.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(Math.random() * 1000000).toString().padStart(6, '0');
  return `REQ-${date}-${rand}`;
}

function normalizeCenterName(value) {
  if (!value) return null;
  return String(value).replace(/(科学数据中心|分中心)$/, '').trim();
}

/** Resolve which subcenter owns this resource.
 *  Priority:
 *   1. Explicit resource_subcenter_map entry
 *   2. kxsj type: derive from centerCode → subcenters.kxsj_code
 *   3. kxsj type: derive from centerName → subcenters.name
 *   4. Explicit subcenterId from UI/API fallback context
 *   5. geo type: hardcoded to 'geo-spatial'
 */
export async function resolveSubcenter(resourceType, resourceId, centerCode, { centerName, subcenterId } = {}) {
  const mapRow = await pool.query(
    `SELECT subcenter_id FROM resource_subcenter_map
     WHERE resource_type = $1 AND resource_id = $2 LIMIT 1`,
    [resourceType, resourceId],
  );
  if (mapRow.rows.length > 0) return mapRow.rows[0].subcenter_id;

  if (resourceType === 'kxsj' && centerCode != null) {
    const scRow = await pool.query(
      `SELECT id FROM subcenters WHERE kxsj_code = $1 AND is_active = TRUE LIMIT 1`,
      [Number(centerCode)],
    );
    if (scRow.rows.length > 0) return scRow.rows[0].id;
  }

  const normalizedCenterName = normalizeCenterName(centerName);
  if (resourceType === 'kxsj' && normalizedCenterName) {
    const scRow = await pool.query(
      `SELECT id FROM subcenters
       WHERE is_active = TRUE
         AND (
           name = $1
           OR short_name = $1
           OR name = $2
           OR regexp_replace(name, '(科学数据中心|分中心)$', '') = $1
           OR regexp_replace(COALESCE(short_name, ''), '(科学数据中心|分中心)$', '') = $1
         )
       LIMIT 1`,
      [normalizedCenterName, centerName],
    );
    if (scRow.rows.length > 0) return scRow.rows[0].id;
  }

  if (subcenterId) {
    const scRow = await pool.query(
      `SELECT id FROM subcenters WHERE id = $1 AND is_active = TRUE LIMIT 1`,
      [subcenterId],
    );
    if (scRow.rows.length > 0) return scRow.rows[0].id;
  }

  if (resourceType === 'geo') return 'geo-spatial';

  return null;
}

function publicSubcenterWebsite(subcenter) {
  if (!subcenter) return null;
  if (subcenter.id === 'geo-spatial') return process.env.GEO_SPATIAL_FRONTEND_URL || 'http://localhost:5174';
  return null;
}

export async function getSubcenter(subcenterId) {
  const { rows } = await pool.query(
    `SELECT id, name, short_name, kxsj_code, has_own_system, api_endpoint, api_key FROM subcenters WHERE id = $1`,
    [subcenterId],
  );
  return rows[0] ?? null;
}

export async function resolveSubcenterInfo(resourceType, resourceId, centerCode, centerName) {
  const subcenterId = await resolveSubcenter(resourceType, resourceId, centerCode, { centerName });
  if (!subcenterId) return null;

  return getSubcenterInfo(subcenterId);
}

export async function getSubcenterInfo(subcenterId) {
  const subcenter = await getSubcenter(subcenterId);
  if (!subcenter) return null;

  return {
    id: subcenter.id,
    name: normalizeCenterName(subcenter.name) ?? subcenter.name,
    shortName: subcenter.short_name ?? null,
    kxsjCode: subcenter.kxsj_code == null ? null : Number(subcenter.kxsj_code),
    hasOwnSystem: Boolean(subcenter.has_own_system),
    website: publicSubcenterWebsite(subcenter),
  };
}

export async function createAccessRequest(data) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const requestNo = generateRequestNo();

    const insertReq = await client.query(
      `INSERT INTO access_requests (
        request_no,
        user_id, applicant_name, applicant_org, applicant_email, applicant_phone, applicant_ip,
        resource_id, resource_type, resource_name, resource_detail, subcenter_id,
        purpose, use_scenario, attachment_path, attachment_id,
        status
      ) VALUES (
        $1,
        $2, $3, $4, $5, $6, $7::inet,
        $8, $9, $10, $11, $12,
        $13, $14, $15, $16,
        'submitted'
      ) RETURNING id, request_no, created_at`,
      [
        requestNo,
        data.userId, data.applicantName, data.applicantOrg,
        data.applicantEmail ?? null, data.applicantPhone ?? null, data.applicantIp ?? null,
        data.resourceId, data.resourceType, data.resourceName,
        data.resourceDetail ?? null, data.subcenterId ?? null,
        data.purpose, data.useScenario ?? null,
        data.attachmentPath ?? null, data.attachmentId ?? null,
      ],
    );
    const req = insertReq.rows[0];
    const reqId = req.id; // BIGINT

    // Approval record: submit
    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, acted_at)
       VALUES ($1, $2, 'user', $3, 'submit', now())`,
      [reqId, data.userId, data.applicantName],
    );

    // Auto-dispatch if subcenter resolved
    if (data.subcenterId) {
      await client.query(
        `INSERT INTO dispatch_records (request_id, resource_id, subcenter_id, dispatch_source, status)
         VALUES ($1, $2, $3, 'auto', 'pending')`,
        [reqId, data.resourceId, data.subcenterId],
      );

      await client.query(
        `UPDATE access_requests SET status = 'pending_subcenter', updated_at = now() WHERE id = $1`,
        [reqId],
      );

      await client.query(
        `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
         VALUES ($1, 'system', 'system', '系统自动', 'dispatch', $2, now())`,
        [reqId, `已自动分发至分中心 ${data.subcenterId}`],
      );
    }

    await client.query('COMMIT');
    return { requestNo: req.request_no, requestId: reqId, createdAt: req.created_at };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listUserRequests(userId, { limit = 20, offset = 0 } = {}) {
  const { rows } = await pool.query(
    `SELECT ar.id, ar.request_no, ar.resource_name, ar.resource_type, ar.status,
            ar.subcenter_id, s.name AS subcenter_name, ar.purpose, ar.created_at, ar.updated_at
     FROM access_requests ar
     LEFT JOIN subcenters s ON s.id = ar.subcenter_id
     WHERE ar.user_id = $1
     ORDER BY ar.created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM access_requests WHERE user_id = $1`,
    [userId],
  );
  return { data: rows, total: count.rows[0].total };
}

export async function getUserRequestById(requestId, userId) {
  const { rows } = await pool.query(
    `SELECT ar.*, s.name AS subcenter_name, host(ar.applicant_ip) AS applicant_ip_str
     FROM access_requests ar
     LEFT JOIN subcenters s ON s.id = ar.subcenter_id
     WHERE ar.id = $1 AND ar.user_id = $2`,
    [requestId, userId],
  );
  if (rows.length === 0) return null;
  const req = rows[0];

  const [approvalRes, dispatchRes] = await Promise.all([
    pool.query(
      `SELECT actor_role, actor_name, action, note, acted_at
       FROM approval_records WHERE request_id = $1 ORDER BY acted_at`,
      [req.id],
    ),
    pool.query(
      `SELECT dr.resource_id, dr.subcenter_id, s.name AS subcenter_name,
              dr.dispatch_source, dr.status, dr.attempts, dr.last_error, dr.dispatched_at, dr.created_at
       FROM dispatch_records dr
       LEFT JOIN subcenters s ON s.id = dr.subcenter_id
       WHERE dr.request_id = $1 ORDER BY dr.created_at`,
      [req.id],
    ),
  ]);

  req.approvalRecords = approvalRes.rows;
  req.dispatchRecords = dispatchRes.rows;
  // allowed_ips is inet[] from postgres; convert to string array
  if (Array.isArray(req.allowed_ips)) {
    req.allowed_ips_str = req.allowed_ips;
  }
  return req;
}

// ── Admin functions ──────────────────────────────────────────────────────────

export async function listAllRequests({
  status, dateStart, dateEnd, subcenterId, userSearch, resourceName, resourceId,
  limit = 20, offset = 0,
}) {
  const conditions = [];
  const params = [];
  let i = 1;

  if (status) { conditions.push(`ar.status = $${i++}`); params.push(status); }
  if (dateStart) { conditions.push(`ar.created_at >= $${i++}`); params.push(dateStart); }
  if (dateEnd) { conditions.push(`ar.created_at::date <= $${i++}::date`); params.push(dateEnd); }
  if (subcenterId) { conditions.push(`ar.subcenter_id = $${i++}`); params.push(subcenterId); }
  if (userSearch) {
    conditions.push(`(ar.user_id ILIKE $${i} OR ar.applicant_name ILIKE $${i})`);
    params.push(`%${userSearch}%`);
    i++;
  }
  if (resourceName) { conditions.push(`ar.resource_name ILIKE $${i++}`); params.push(`%${resourceName}%`); }
  if (resourceId) { conditions.push(`ar.resource_id = $${i++}`); params.push(resourceId); }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows } = await pool.query(
    `SELECT ar.id, ar.request_no, ar.user_id, ar.applicant_name, ar.applicant_org,
            ar.resource_name, ar.resource_id, ar.resource_type,
            ar.subcenter_id, s.name AS subcenter_name,
            ar.status, ar.created_at, ar.updated_at
     FROM access_requests ar
     LEFT JOIN subcenters s ON s.id = ar.subcenter_id
     ${where}
     ORDER BY ar.created_at DESC
     LIMIT $${i++} OFFSET $${i++}`,
    [...params, limit, offset],
  );

  const count = await pool.query(
    `SELECT COUNT(*)::int AS total FROM access_requests ar ${where}`,
    params,
  );

  return { data: rows, total: count.rows[0].total };
}

export async function getRequestByIdAdmin(requestId) {
  const { rows } = await pool.query(
    `SELECT ar.*, s.name AS subcenter_name, host(ar.applicant_ip) AS applicant_ip_str
     FROM access_requests ar
     LEFT JOIN subcenters s ON s.id = ar.subcenter_id
     WHERE ar.id = $1`,
    [requestId],
  );
  if (rows.length === 0) return null;
  const req = rows[0];

  const [approvalRes, dispatchRes] = await Promise.all([
    pool.query(
      `SELECT actor_role, actor_name, action, note, acted_at
       FROM approval_records WHERE request_id = $1 ORDER BY acted_at`,
      [req.id],
    ),
    pool.query(
      `SELECT dr.resource_id, dr.subcenter_id, s.name AS subcenter_name,
              dr.dispatch_source, dr.status, dr.attempts, dr.last_error, dr.dispatched_at, dr.created_at
       FROM dispatch_records dr
       LEFT JOIN subcenters s ON s.id = dr.subcenter_id
       WHERE dr.request_id = $1 ORDER BY dr.created_at`,
      [req.id],
    ),
  ]);

  req.approvalRecords = approvalRes.rows;
  req.dispatchRecords = dispatchRes.rows;
  if (Array.isArray(req.allowed_ips)) {
    req.allowed_ips_str = req.allowed_ips;
  }
  return req;
}

export async function prepareRedispatch(requestId, actorId, actorName) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT ar.*, s.api_endpoint, s.api_key, s.has_own_system,
              host(ar.applicant_ip) AS applicant_ip_str
       FROM access_requests ar
       LEFT JOIN subcenters s ON s.id = ar.subcenter_id
       WHERE ar.id = $1`,
      [requestId],
    );

    if (rows.length === 0) throw new Error('申请不存在');
    const req = rows[0];

    if (!req.subcenter_id) throw new Error('该申请没有关联分中心，无法分发');
    if (req.status === 'cancelled') throw new Error('已撤销的申请无法重新分发');

    const hasOwnSystem = Boolean(req.has_own_system && req.api_endpoint);
    const dispatchStatus = hasOwnSystem ? 'pending' : 'skipped';

    await client.query(
      `INSERT INTO dispatch_records (request_id, resource_id, subcenter_id, dispatch_source, status)
       VALUES ($1, $2, $3, 'manual', $4)`,
      [requestId, req.resource_id, req.subcenter_id, dispatchStatus],
    );

    if (req.status !== 'pending_subcenter') {
      await client.query(
        `UPDATE access_requests SET status = 'pending_subcenter', updated_at = now() WHERE id = $1`,
        [requestId],
      );
    }

    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'admin', $3, 'dispatch', '管理员手动重新分发', now())`,
      [requestId, actorId, actorName],
    );

    await client.query(
      `INSERT INTO operation_logs (actor_id, actor_role, actor_name, module, action, target_type, target_id, detail)
       VALUES ($1, 'admin', $2, 'access_request', 'admin_redispatch', 'access_request', $3, $4::jsonb)`,
      [actorId, actorName, String(requestId),
       JSON.stringify({ requestNo: req.request_no, subcenterId: req.subcenter_id })],
    );

    await client.query('COMMIT');

    return {
      requestId: req.id,
      requestNo: req.request_no,
      subcenterId: req.subcenter_id,
      apiEndpoint: req.api_endpoint,
      apiKey: req.api_key,
      hasOwnSystem,
      resourceId: req.resource_id,
      resourceName: req.resource_name,
      userId: req.user_id,
      applicantName: req.applicant_name,
      applicantOrg: req.applicant_org,
      applicantEmail: req.applicant_email,
      applicantPhone: req.applicant_phone,
      applicantIp: req.applicant_ip_str,
      purpose: req.purpose,
      useScenario: req.use_scenario,
      resourceDetail: req.resource_detail,
      attachmentPath: req.attachment_path,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Main center: approve a submitted request and dispatch it to the resolved or specified subcenter */
export async function adminApproveAndDispatch(requestId, actorId, actorName, note, subcenterId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT ar.*, host(ar.applicant_ip) AS applicant_ip_str
       FROM access_requests ar
       WHERE ar.id = $1`,
      [requestId],
    );
    if (rows.length === 0) throw new Error('申请不存在');
    const req = rows[0];
    if (req.status !== 'submitted') throw new Error('只有"待主中心审核"状态的申请才能执行此操作');

    const resolvedSubcenterId = subcenterId || req.subcenter_id;
    if (!resolvedSubcenterId) throw new Error('请指定目标分中心');

    const scRow = await client.query(
      `SELECT id, name, has_own_system, api_endpoint, api_key FROM subcenters WHERE id = $1 AND is_active = TRUE`,
      [resolvedSubcenterId],
    );
    if (scRow.rows.length === 0) throw new Error('指定的分中心不存在或未激活');
    const sc = scRow.rows[0];

    await client.query(
      `UPDATE access_requests
       SET status = 'pending_subcenter',
           subcenter_id = $1,
           main_reviewer_id = $2,
           main_reviewed_at = now(),
           main_review_note = $3,
           updated_at = now()
       WHERE id = $4`,
      [resolvedSubcenterId, actorId, note ?? null, requestId],
    );

    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'admin', $3, 'main_approve', $4, now())`,
      [requestId, actorId, actorName, note ?? null],
    );

    const hasOwnSystem = Boolean(sc.has_own_system && sc.api_endpoint);
    const dispatchStatus = hasOwnSystem ? 'pending' : 'skipped';

    await client.query(
      `INSERT INTO dispatch_records (request_id, resource_id, subcenter_id, dispatch_source, status)
       VALUES ($1, $2, $3, 'manual', $4)`,
      [requestId, req.resource_id, resolvedSubcenterId, dispatchStatus],
    );

    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'admin', $3, 'dispatch', $4, now())`,
      [requestId, actorId, actorName, `主中心审核通过，分发至 ${sc.name}`],
    );

    await client.query(
      `INSERT INTO operation_logs (actor_id, actor_role, actor_name, module, action, target_type, target_id, detail)
       VALUES ($1, 'admin', $2, 'access_request', 'admin_approve', 'access_request', $3, $4::jsonb)`,
      [actorId, actorName, String(requestId),
       JSON.stringify({ requestNo: req.request_no, subcenterId: resolvedSubcenterId })],
    );

    await client.query('COMMIT');

    return {
      requestId: req.id,
      requestNo: req.request_no,
      subcenterId: resolvedSubcenterId,
      apiEndpoint: sc.api_endpoint,
      apiKey: sc.api_key,
      hasOwnSystem,
      resourceId: req.resource_id,
      resourceName: req.resource_name,
      userId: req.user_id,
      applicantName: req.applicant_name,
      applicantOrg: req.applicant_org,
      applicantEmail: req.applicant_email,
      applicantPhone: req.applicant_phone,
      applicantIp: req.applicant_ip_str,
      purpose: req.purpose,
      useScenario: req.use_scenario,
      resourceDetail: req.resource_detail,
      attachmentPath: req.attachment_path,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Main center: reject a submitted request */
export async function adminMainReject(requestId, actorId, actorName, reason) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT id, request_no, status FROM access_requests WHERE id = $1`,
      [requestId],
    );
    if (rows.length === 0) throw new Error('申请不存在');
    const req = rows[0];
    if (req.status !== 'submitted') throw new Error('只有"待主中心审核"状态的申请才能驳回');

    await client.query(
      `UPDATE access_requests
       SET status = 'main_rejected',
           rejection_reason = $1,
           main_reviewer_id = $2,
           main_reviewed_at = now(),
           updated_at = now()
       WHERE id = $3`,
      [reason ?? null, actorId, requestId],
    );

    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'admin', $3, 'main_reject', $4, now())`,
      [requestId, actorId, actorName, reason ?? '主中心驳回申请'],
    );

    await client.query(
      `INSERT INTO operation_logs (actor_id, actor_role, actor_name, module, action, target_type, target_id, detail)
       VALUES ($1, 'admin', $2, 'access_request', 'admin_main_reject', 'access_request', $3, $4::jsonb)`,
      [actorId, actorName, String(requestId),
       JSON.stringify({ requestNo: req.request_no, reason })],
    );

    await client.query('COMMIT');
    return { requestNo: req.request_no };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function adminCancelRequest(requestId, actorId, actorName, reason) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT id, request_no, status FROM access_requests WHERE id = $1`,
      [requestId],
    );

    if (rows.length === 0) throw new Error('申请不存在');
    const req = rows[0];

    if (req.status === 'cancelled') throw new Error('申请已经是撤销状态');
    if (req.status === 'downloaded') throw new Error('该申请数据已被下载，无法撤销');

    await client.query(
      `UPDATE access_requests SET status = 'cancelled', rejection_reason = $1, updated_at = now()
       WHERE id = $2`,
      [reason ?? null, requestId],
    );

    await client.query(
      `INSERT INTO approval_records (request_id, actor_id, actor_role, actor_name, action, note, acted_at)
       VALUES ($1, $2, 'admin', $3, 'cancel', $4, now())`,
      [requestId, actorId, actorName, reason ?? '管理员撤回申请'],
    );

    await client.query(
      `INSERT INTO operation_logs (actor_id, actor_role, actor_name, module, action, target_type, target_id, detail)
       VALUES ($1, 'admin', $2, 'access_request', 'admin_cancel', 'access_request', $3, $4::jsonb)`,
      [actorId, actorName, String(requestId),
       JSON.stringify({ requestNo: req.request_no, reason })],
    );

    await client.query('COMMIT');
    return { requestNo: req.request_no };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
