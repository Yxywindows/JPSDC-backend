import express from 'express';
import {
  getTopicBySlug,
  getTopicFacets,
  listTopicDatasets,
  listTopics,
  rebuildTopicRelations,
} from '../repositories/topicsRepository.js';

export const topicsRouter = express.Router();

topicsRouter.get('/', async (_req, res, next) => {
  try {
    const topics = await listTopics();
    res.json(topics);
  } catch (error) {
    next(error);
  }
});

// /rebuild must be registered before /:slug to avoid route collision
topicsRouter.post('/rebuild', async (_req, res, next) => {
  try {
    const result = await rebuildTopicRelations();
    res.json({ ok: true, ...result });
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

topicsRouter.get('/:slug/datasets', async (req, res, next) => {
  try {
    const result = await listTopicDatasets(req.params.slug, req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

topicsRouter.get('/:slug/facets', async (req, res, next) => {
  try {
    const facets = await getTopicFacets(req.params.slug, req.query);
    res.json(facets);
  } catch (error) {
    next(error);
  }
});
