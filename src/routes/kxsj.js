import express from 'express';
import {
  buildKxsjResourcePayload,
  getKxsjHomeLive,
  getKxsjHomeSubjectAreasLive,
  getKxsjResourceFacetsLive,
  getKxsjResourceStatsLive,
  getKxsjResourceLive,
  getKxsjSpecialLive,
  listKxsjResourcesLive,
  listKxsjSpecialsLive,
  postKxsjResourcePayload,
} from '../services/kxsjLiveClient.js';
import {
  getKxsjCenterStats,
  getKxsjGrowthTrend,
  getKxsjOrgStats,
  getKxsjResource,
  getKxsjResourceFacets,
  getKxsjResourceStats,
  getKxsjResourceThemes,
  getKxsjSpecial,
  listKxsjResources,
  listKxsjSpecials,
} from '../repositories/kxsjRepository.js';
import { resolveSubcenterInfo } from '../repositories/accessRequestRepository.js';

export const kxsjRouter = express.Router();

function withSubcenterFields(resource, subcenter) {
  if (!resource || !subcenter) return resource;
  resource.subcenter = subcenter;
  resource.center_code = resource.center_code ?? subcenter.kxsjCode ?? null;
  resource.center_name = resource.center_name ?? subcenter.name ?? null;
  resource.centerCode = resource.center_code;
  resource.centerName = resource.center_name;
  return resource;
}

async function attachSubcenterInfo(resource, fallbackId, fallbackCenterName) {
  if (!resource) return resource;
  const resourceId = resource.source_id ?? resource.root_id ?? resource.resources_id ?? fallbackId;
  const centerName = resource.center_name ?? resource.centerName ?? fallbackCenterName;
  const subcenter = await resolveSubcenterInfo(
    'kxsj',
    resourceId,
    resource.center_code ?? resource.centerCode,
    centerName,
  );
  return withSubcenterFields(resource, subcenter);
}

async function getKxsjResourceWithOwnership(id, fallbackCenterName) {
  const localResource = await getKxsjResource(id);
  if (localResource) return attachSubcenterInfo(localResource, id, fallbackCenterName);
  return null;
}

kxsjRouter.post('/live/resources/raw', async (req, res, next) => {
  try {
    const payload = Object.keys(req.body || {}).length
      ? req.body
      : buildKxsjResourcePayload(req.query);
    const result = await postKxsjResourcePayload(payload);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/resources/payload', (req, res) => {
  res.json(buildKxsjResourcePayload(req.query));
});

kxsjRouter.get('/live/home', async (req, res, next) => {
  try {
    const home = await getKxsjHomeLive(req.query);
    res.json(home);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/home/subject-areas', async (req, res, next) => {
  try {
    const subjectAreas = await getKxsjHomeSubjectAreasLive(req.query);
    res.json({ data: subjectAreas });
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/resources', async (req, res, next) => {
  try {
    const result = await listKxsjResourcesLive(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/resources/facets', async (req, res, next) => {
  try {
    const facets = await getKxsjResourceFacetsLive(req.query);
    res.json(facets);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/resources/stats', async (req, res, next) => {
  try {
    const stats = await getKxsjResourceStatsLive(req.query);
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/resources/:id', async (req, res, next) => {
  try {
    const resource = await getKxsjResourceLive(req.params.id, req.query);
    if (!resource) {
      res.status(404).json({ error: 'resource not found' });
      return;
    }
    await attachSubcenterInfo(resource, req.params.id, req.query.centerName);
    res.json({ data: resource });
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/specials', async (req, res, next) => {
  try {
    const result = await listKxsjSpecialsLive(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/live/specials/:id', async (req, res, next) => {
  try {
    const special = await getKxsjSpecialLive(req.params.id, req.query);
    if (!special) {
      res.status(404).json({ error: 'special not found' });
      return;
    }
    res.json({ data: special });
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources', async (req, res, next) => {
  try {
    const result = await listKxsjResources(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/growth-trend', async (req, res, next) => {
  try {
    const days = Math.max(7, Math.min(90, Number(req.query.days) || 30));
    const trend = await getKxsjGrowthTrend(days);
    res.json(trend);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/stats', async (_req, res, next) => {
  try {
    const stats = await getKxsjResourceStats();
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/center-stats', async (_req, res, next) => {
  try {
    const stats = await getKxsjCenterStats();
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/org-stats', async (_req, res, next) => {
  try {
    const stats = await getKxsjOrgStats();
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/facets', async (req, res, next) => {
  try {
    const { centerName } = req.query;
    const facets = await getKxsjResourceFacets({ centerName: centerName || undefined });
    res.json(facets);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/themes', async (_req, res, next) => {
  try {
    const themes = await getKxsjResourceThemes();
    res.json(themes);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/resources/:id', async (req, res, next) => {
  try {
    const resource = await getKxsjResourceWithOwnership(req.params.id, req.query.centerName);
    if (!resource) {
      res.status(404).json({ error: 'resource not found' });
      return;
    }
    res.json({ data: resource });
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/logo-proxy', async (req, res, next) => {
  try {
    const { url } = req.query;
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'url required' });
      return;
    }
    const parsed = new URL(url);
    if (parsed.hostname !== 'kxsj.jssic.cn') {
      res.status(403).json({ error: 'forbidden host' });
      return;
    }
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!upstream.ok) {
      res.status(upstream.status).end();
      return;
    }
    const contentType = upstream.headers.get('content-type') ?? 'image/png';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buf = await upstream.arrayBuffer();
    res.send(Buffer.from(buf));
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/specials', async (req, res, next) => {
  try {
    const result = await listKxsjSpecials(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

kxsjRouter.get('/specials/:id', async (req, res, next) => {
  try {
    const special = await getKxsjSpecial(req.params.id);
    if (!special) {
      res.status(404).json({ error: 'special not found' });
      return;
    }
    res.json({ data: special });
  } catch (error) {
    next(error);
  }
});
