import axios from 'axios';
import { pool } from '../db/pool.js';

function getDispatchErrorMessage(err) {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const responseData = err.response?.data;
    const responseText = responseData
      ? ` response=${typeof responseData === 'string' ? responseData : JSON.stringify(responseData)}`
      : '';
    return [err.code, err.message, status ? `status=${status}` : '', responseText]
      .filter(Boolean)
      .join(' ');
  }

  return err?.message ?? String(err);
}

/**
 * HTTP dispatch to subcenter and update dispatch_records by requestId.
 */
export async function httpDispatch(requestId, subcenterId, apiEndpoint, apiKey, payload) {
  try {
    await axios.post(
      `${apiEndpoint}/api/internal/receive-dispatch`,
      payload,
      {
        headers: { 'X-API-Key': apiKey ?? 'geo-spatial-internal-key-2026' },
        timeout: 8000,
      },
    );

    await pool.query(
      `UPDATE dispatch_records
       SET status = 'success', dispatched_at = now(), attempts = attempts + 1
       WHERE request_id = $1 AND subcenter_id = $2 AND status = 'pending'`,
      [requestId, subcenterId],
    );
  } catch (err) {
    const msg = getDispatchErrorMessage(err);
    console.warn(`[dispatch] failed to send to subcenter ${subcenterId}: ${msg}`);
    await pool.query(
      `UPDATE dispatch_records
       SET status = 'failed', last_error = $1, attempts = attempts + 1
       WHERE request_id = $2 AND subcenter_id = $3 AND status = 'pending'`,
      [msg, requestId, subcenterId],
    ).catch(() => {});
  }
}
