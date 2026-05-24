import express from 'express';
import { getTopicBySlug, listTopics } from '../repositories/topicsRepository.js';

export const topicsRouter = express.Router();

topicsRouter.get('/', async (_req, res, next) => {
  try {
    res.json(await listTopics());
  } catch (error) {
    next(error);
  }
});

topicsRouter.get('/:slug', async (req, res, next) => {
  try {
    const topic = await getTopicBySlug(req.params.slug);
    if (!topic) {
      res.status(404).json({ error: 'topic not found' });
      return;
    }
    res.json(topic);
  } catch (error) {
    next(error);
  }
});
