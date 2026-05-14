import express from 'express';
import { getDatasetByGuid, getFacets, getKeywordCloud, getOrgStats, getStats, getThemes, listDatasets } from '../repositories/datasetsRepository.js';

export const datasetsRouter = express.Router();

datasetsRouter.get('/', async (req, res, next) => {
  try {
    const result = await listDatasets(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

// /stats and /facets must be registered before /:guid to avoid route collision
datasetsRouter.get('/stats', async (_req, res, next) => {
  try {
    const stats = await getStats();
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

datasetsRouter.get('/organizations', async (_req, res, next) => {
  try {
    const orgs = await getOrgStats();
    res.json(orgs);
  } catch (error) {
    next(error);
  }
});

datasetsRouter.get('/themes', async (_req, res, next) => {
  try {
    const themes = await getThemes();
    res.json(themes);
  } catch (error) {
    next(error);
  }
});

// GET /api/datasets/keyword-cloud?top=50&discipline=xxx&status=open
datasetsRouter.get('/keyword-cloud', async (req, res, next) => {
  try {
    const { top, discipline, status } = req.query;
    const result = await getKeywordCloud({
      top: top ? Number(top) : 50,
      discipline: discipline || undefined,
      status: status || undefined,
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

datasetsRouter.get('/facets', async (req, res, next) => {
  try {
    const facets = await getFacets(req.query);
    res.json(facets);
  } catch (error) {
    next(error);
  }
});

datasetsRouter.get('/:guid', async (req, res, next) => {
  try {
    const dataset = await getDatasetByGuid(req.params.guid);

    if (!dataset) {
      res.status(404).json({ error: 'dataset not found' });
      return;
    }

    res.json({ data: dataset });
  } catch (error) {
    next(error);
  }
});

