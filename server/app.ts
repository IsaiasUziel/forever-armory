import express from 'express';
import type { ErrorRequestHandler } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ZodError } from 'zod';
import { BlizzardClient } from './blizzard';
import { AppError } from './errors';
import { generateGuide } from './guide';
import { lookupSchema, guideRequestSchema, spellQuerySchema } from './schemas';
import { createViewerAssetHandler } from './viewer-assets';

export function createApp(
  env: NodeJS.ProcessEnv = process.env,
  client = new BlizzardClient({
    clientId: env.BLIZZARD_CLIENT_ID,
    clientSecret: env.BLIZZARD_CLIENT_SECRET,
  }),
) {
  const app = express();
  const model = env.OPENROUTER_MODEL || 'openai/gpt-4.1-mini';
  app.disable('x-powered-by');
  app.use(express.json({ limit: '24kb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.get('/api/status', (_req, res) =>
    res.json({
      blizzardConfigured: Boolean(
        env.BLIZZARD_CLIENT_ID && env.BLIZZARD_CLIENT_SECRET,
      ),
      aiConfigured: Boolean(env.OPENROUTER_API_KEY),
      model,
    }),
  );
  app.get('/api/viewer-assets/{*assetPath}', createViewerAssetHandler());
  app.get('/api/character', async (req, res) => {
    const query = lookupSchema.parse(req.query);
    res.json(await client.character(query.region, query.name, query.surname));
  });
  app.get('/api/spells', async (req, res) => {
    const query = spellQuerySchema.parse(req.query);
    res.json(await client.spellCatalog(query.region, query.class, query.race));
  });
  let activeGuides = 0;
  app.post('/api/guide', async (req, res) => {
    const input = guideRequestSchema.parse(req.body);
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
        'Add OPENROUTER_API_KEY to .env and restart the server to generate a guide.',
      );
    activeGuides++;
    try {
      const character = await client.character(
        input.character.region,
        input.character.name,
        input.character.surname,
      );
      res.json(
        await generateGuide(input, character, env.OPENROUTER_API_KEY, model),
      );
    } finally {
      activeGuides--;
    }
  });
  app.use('/api', (_req, res) =>
    res.status(404).json({ code: 'NOT_FOUND', error: 'API route not found.' }),
  );
  const dist = resolve(import.meta.dirname, '../dist');
  if (existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('/{*path}', (_req, res) =>
      res.sendFile(resolve(dist, 'index.html')),
    );
  }
  const errors: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
    if (err instanceof ZodError) {
      res
        .status(400)
        .json({
          code: 'INVALID_INPUT',
          error: err.issues
            .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
            .join('; '),
        });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({ code: err.code, error: err.message });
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
