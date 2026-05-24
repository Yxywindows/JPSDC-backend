import express from 'express';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { kxsjRouter } from './routes/kxsj.js';
import { topicsRouter } from './routes/topics.js';
import { accessRequestsRouter } from './routes/accessRequests.js';
import { uploadRouter } from './routes/upload.js';
import { internalRouter } from './routes/internal.js';
import { adminRouter } from './routes/adminAccessRequests.js';
import { downloadRouter } from './routes/download.js';
import { publicationsRouter } from './routes/publications.js';
import { adminPublicationsRouter } from './routes/adminPublications.js';

const app = express();

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
  next();
});

app.use(express.json({ limit: '2mb' }));

app.get('/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.use('/api/kxsj', kxsjRouter);
app.use('/api/topics', topicsRouter);
app.use('/api/access-requests', accessRequestsRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/internal', internalRouter);
app.use('/api/admin', adminRouter);
app.use('/api/download', downloadRouter);
app.use('/api/publications', publicationsRouter);
app.use('/api/admin/publications', adminPublicationsRouter);

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error?.isAxiosError) {
    res.status(502).json({
      error: 'kxsj upstream request failed',
      message: error.message,
      code: error.code,
      status: error.response?.status,
      detail: error.response?.data ?? null,
    });
    return;
  }
  res.status(500).json({ error: 'internal server error' });
});

app.listen(config.port, () => {
  console.log(`jiangsu-center backend listening on ${config.port}`);
});
