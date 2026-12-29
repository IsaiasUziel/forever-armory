import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ZodType } from 'zod';
import { BlizzardClient } from './blizzard';
import { DEFAULT_MODEL } from './ai-models';
import { AppError } from './errors';
import { GuideService, generateGuide } from './guide';
import { planInLink, planLinkIn } from '../shared/plan-link';
import { linkPreview, parseCharacterPath, wantsLinkPreview } from './link-preview';
import {
  RateLimiter,
  clientKey,
  consumeAll,
  rateLimit,
  type LimitRule,
  type LimitStatus,
} from './rate-limit';
import { convexPersistence, type Persistence } from './persistence';
import { runtimeStore } from './shared-store';
import {
  guideRequestSchema,
  lookupSchema,
  searchRecordSchema,
  spellQuerySchema,
  recipeIconQuerySchema,
  talentTreeQuerySchema,
} from './schemas';
import { createGameArtHandler, createViewerAssetHandler } from './viewer-assets';

const perClient = (
  name: string,
  limit: number,
  windowSeconds: number,
  extra: Partial<LimitRule> = {},
): LimitRule => ({ name, limit, windowSeconds, ...extra });

/** Rejects bad client input as a 400; upstream schema failures stay 502. */
function parseInput<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError(
    400,
    'INVALID_INPUT',
    result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; '),
  );
}

const BRANCHES_TIMEOUT_MS = 2500;
const GUIDE_STORE_TTL_SECONDS = 30 * 86400;

/** Only the armory's own pages may spend its budgets or move its counts. */
function rejectCrossSite(site: string | string[] | undefined) {
  if (site && site !== 'same-origin' && site !== 'none')
    throw new AppError(
      403,
      'CROSS_SITE',
      'This request can only come from the armory itself.',
    );
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function createApp(
  env: NodeJS.ProcessEnv = process.env,
  client = new BlizzardClient({
    clientId: env.BLIZZARD_CLIENT_ID,
    clientSecret: env.BLIZZARD_CLIENT_SECRET,
  }),
  store = runtimeStore(env),
  persistence: Persistence | undefined = convexPersistence(env),
) {
  const app = express();
  const model = env.OPENROUTER_MODEL || DEFAULT_MODEL;
  const limiter = new RateLimiter(store);
  const guides = persistence
    ? new GuideService(
        persistence.guides,
        (input, character, key, model) =>
          generateGuide(input, character, key, model, (record) =>
            persistence
              .recordGuideQuality(record)
              .catch(() => console.warn('could not record plan quality')),
          ),
        GUIDE_STORE_TTL_SECONDS,
      )
    : new GuideService(store);
  const limit = (...rules: LimitRule[]) => rateLimit(limiter, env, ...rules);
  const guideDailyLimit: LimitRule = {
    name: 'guide-global-day',
    limit: positiveInt(env.GUIDE_DAILY_LIMIT, 150),
    windowSeconds: 86400,
    global: true,
    shared: true,
    message: "Today's shared budget for AI plans is used up.",
  };
  const characterLimits: LimitRule[] = [
    perClient('character-min', 20, 60, {
      message: 'Too many character lookups.',
    }),
    perClient('character-hour', 200, 3600, {
      shared: true,
      message: 'Too many character lookups.',
    }),
    {
      name: 'character-global-hour',
      limit: 600,
      windowSeconds: 3600,
      global: true,
      shared: true,
      message: 'The armory is very busy right now.',
    },
  ];
  app.disable('x-powered-by');
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.get('/api/status', limit(perClient('status', 60, 60)), (_req, res) => {
    if (env.BLIZZARD_CLIENT_ID && env.OPENROUTER_API_KEY)
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
    res.json({
      blizzardConfigured: Boolean(
        env.BLIZZARD_CLIENT_ID && env.BLIZZARD_CLIENT_SECRET,
      ),
      aiConfigured: Boolean(env.OPENROUTER_API_KEY),
      model,
    });
  });
  app.get(
    '/api/viewer-assets/{*assetPath}',
    limit(perClient('viewer-assets', 600, 60)),
    createViewerAssetHandler(),
  );
  app.get(
    '/api/game-art/:kind/:file',
    limit(perClient('game-art', 300, 60)),
    createGameArtHandler(),
  );
  app.get(
    '/api/character',
    limit(...characterLimits),
    async (req, res) => {
      const query = parseInput(lookupSchema, req.query);
      const character = await client
        .character(query.region, query.name, query.surname)
        .catch(async (error: unknown) => {
          if (error instanceof AppError && error.code === 'BLIZZARD_NOT_FOUND')
            error.suggestions = await persistence
              ?.similarCharacters(query)
              .catch(() => undefined);
          throw error;
        });
      await persistence
        ?.saveCharacter(character)
        .catch(() => console.warn('could not store character'));
      if (!character.incomplete)
        res.setHeader(
          'Cache-Control',
          'public, max-age=0, s-maxage=60, stale-while-revalidate=60',
        );
      res.json(character);
    },
  );
  const searchBody = express.json({ limit: '1kb' });
  app.post(
    '/api/searches',
    limit(perClient('searches', 20, 60)),
    searchBody,
    async (req, res) => {
      rejectCrossSite(req.headers['sec-fetch-site']);
      const target = parseInput(searchRecordSchema, req.body);
      const counted = persistence
        ? await persistence
            .recordSearch(target, clientKey(req, env))
            .catch(() => {
              console.warn('could not record search');
              return false;
            })
        : false;
      // The public list sits in the CDN for up to a minute. The searcher gets
      // the live one, so a search they just made shows on their way back.
      const characters = persistence
        ? await persistence.topSearches().catch(() => undefined)
        : undefined;
      res.status(202).json({ counted, ...(characters ? { characters } : {}) });
    },
  );
  app.get(
    '/api/top-searches',
    limit(perClient('top-searches', 60, 60)),
    async (_req, res) => {
      if (!persistence) {
        res.json({ characters: [] });
        return;
      }
      const characters = await persistence.topSearches();
      // The CDN answers nearly every visit and never serves a copy older than
      // a minute, which is how long the page trusts the live list a search
      // returned (see use-top-searches). Browsers must not keep a copy: they
      // honour stale-while-revalidate too and would show the old list once.
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader(
        'Vercel-CDN-Cache-Control',
        'max-age=30, stale-while-revalidate=30',
      );
      res.json({ characters });
    },
  );
  app.get('/api/spells', limit(perClient('spells', 60, 60)), async (req, res) => {
    const query = parseInput(spellQuerySchema, req.query);
    const catalog = await client.spellCatalog(
      query.region,
      query.class,
      query.race,
    );
    // Static per deployment, and deployments purge the CDN cache.
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    res.json(catalog);
  });
  app.get(
    '/api/recipe-icons',
    limit(
      perClient('recipe-icons', 30, 60),
      perClient('recipe-icons-hour', 40, 3600, { shared: true }),
      {
        name: 'recipe-icons-global-hour',
        limit: 120,
        windowSeconds: 3600,
        global: true,
        shared: true,
      },
    ),
    async (req, res) => {
      const query = parseInput(recipeIconQuerySchema, req.query);
      const { icons, incomplete } = await client.recipeIcons(
        query.region,
        query.ids,
      );
      if (!incomplete)
        res.setHeader(
          'Cache-Control',
          'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800',
        );
      res.json({ icons, incomplete });
    },
  );
  app.get(
    '/api/talent-trees',
    limit(perClient('talent-trees', 30, 60)),
    async (req, res) => {
      const query = parseInput(talentTreeQuerySchema, req.query);
      const trees = await client.talentTrees(query.region, query.class);
      if (!trees.incomplete)
        res.setHeader(
          'Cache-Control',
          'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
        );
      res.json(trees);
    },
  );
  let activeGuides = 0;
  const guideLimits = [
    perClient('guide-window', 4, 600, {
      shared: true,
      message: 'You can build up to 4 plans every 10 minutes.',
    }),
    perClient('guide-day', 15, 86400, {
      shared: true,
      message: 'You have reached the daily plan limit.',
    }),
  ];
  const guideCallsLimit = perClient('guide-calls-day', 20, 86400, {
    shared: true,
    message: 'You have reached the daily plan limit.',
  });
  const guideBody = express.json({ limit: '24kb' });
  app.post(
    '/api/guide',
    limit(perClient('guide-attempts', 30, 60)),
    guideBody,
    async (req, res) => {
      rejectCrossSite(req.headers['sec-fetch-site']);
      const input = parseInput(guideRequestSchema, req.body);
      if (activeGuides >= 2)
        throw new AppError(
          429,
          'AI_BUSY',
          'Two guides are already being generated. Try again shortly.',
        );
      if (!env.OPENROUTER_API_KEY)
        throw new AppError(
          503,
          'AI_NOT_CONFIGURED',
          'AI plans are not configured on this server.',
        );
      activeGuides++;
      const visitor = clientKey(req, env);
      const spent: LimitRule[] = [];
      let called = false;
      let quota: LimitStatus | undefined;
      const spendPlan = async () => {
        for (const rule of guideLimits) {
          const status = await limiter.consume(rule, visitor);
          spent.push(rule);
          if (!quota || status.remaining < quota.remaining) quota = status;
        }
        await limiter.consume(guideCallsLimit, visitor);
        await limiter.consume(guideDailyLimit, 'all');
        called = true;
      };
      try {
        await consumeAll(limiter, visitor, characterLimits);
        const character = await client.character(
          input.character.region,
          input.character.name,
          input.character.surname,
        );
        const guide = await guides.generate(
          input,
          character,
          env.OPENROUTER_API_KEY,
          model,
          spendPlan,
        );
        if (quota) {
          res.setHeader('RateLimit-Remaining', String(quota.remaining));
          res.setHeader('RateLimit-Reset', String(quota.resetSeconds));
        }
        res.json(guide);
      } catch (error) {
        await Promise.all(spent.map((rule) => limiter.refund(rule, visitor)));
        if (called && error instanceof AppError && ['AI_PAUSED', 'AI_BUSY'].includes(error.code))
          await Promise.all([
            limiter.refund(guideCallsLimit, visitor),
            limiter.refund(guideDailyLimit, 'all'),
          ]);
        throw error;
      } finally {
        activeGuides--;
      }
    },
  );
  app.use('/api', (_req, res) =>
    res.status(404).json({ code: 'NOT_FOUND', error: 'API route not found.' }),
  );
  app.get(
    '/:region/:slug{/:tab}',
    (req, _res, next) => {
      next(
        wantsLinkPreview(req.headers['user-agent']) &&
          parseCharacterPath(req.path)
          ? undefined
          : 'route',
      );
    },
    limit(perClient('link-preview', 30, 60)),
    async (req, res) => {
      const target = parseCharacterPath(req.path);
      const summary = target
        ? await client
            .summary(target.region, target.name, target.surname)
            .catch(() => null)
        : null;
      const { search } = new URL(req.originalUrl, 'https://localhost');
      const link = target?.tab === 'talents' ? planLinkIn({ search, hash: '' }) : null;
      const plan = link && planInLink(link);
      const branches =
        plan && summary
          ? await Promise.race([
              client.talentBranches(target!.region, summary.class).catch(() => []),
              delay(BRANCHES_TIMEOUT_MS, [], { ref: false }),
            ])
          : [];
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(linkPreview(summary, plan && { plan, branches }));
    },
  );
  // On Vercel the CDN serves dist/.
  const dist = resolve(import.meta.dirname, '../dist');
  if (existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('/{*path}', (_req, res) =>
      res.sendFile('index.html', { root: dist }),
    );
  }
  const errors: ErrorRequestHandler = (err: unknown, req, res, _next) => {
    // A failed stream cannot be turned into a JSON error any more.
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (err instanceof AppError) {
      if (err.retryAfterSeconds)
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      res.status(err.status).json({
        code: err.code,
        error: err.message,
        ...(err.retryAfterSeconds
          ? { retryAfterSeconds: err.retryAfterSeconds }
          : {}),
        ...(err.limit ? { limit: err.limit } : {}),
        ...(err.suggestions?.length ? { suggestions: err.suggestions } : {}),
      });
      return;
    }
    if (err instanceof SyntaxError) {
      res
        .status(400)
        .json({ code: 'INVALID_JSON', error: 'Send a valid JSON request.' });
      return;
    }
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      err.type === 'entity.too.large'
    ) {
      res
        .status(413)
        .json({ code: 'BODY_TOO_LARGE', error: 'Request body is too large.' });
      return;
    }
    if (err instanceof URIError) {
      res
        .status(400)
        .json({ code: 'INVALID_INPUT', error: 'Malformed URL.' });
      return;
    }
    // Name and message only: request headers and bodies never reach the logs.
    console.error(
      'request failed',
      req.method,
      req.path,
      err instanceof Error ? `${err.name}: ${err.message.slice(0, 300)}` : 'unknown',
    );
    res
      .status(502)
      .json({
        code: 'UPSTREAM_ERROR',
        error: 'The request could not be completed. Please try again.',
      });
  };
  app.use(errors);
  return app;
}
