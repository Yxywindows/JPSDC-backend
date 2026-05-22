import express from 'express';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { datasetsRouter } from './routes/datasets.js';
import { kxsjRouter } from './routes/kxsj.js';
import { topicsRouter } from './routes/topics.js';

const app = express();

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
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

app.use('/api/datasets', datasetsRouter);
app.use('/api/kxsj', kxsjRouter);
app.use('/api/topics', topicsRouter);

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
  console.log(`backend listening on ${config.port}`);
});
