import { once } from 'node:events';
import type { RequestHandler } from 'express';
import { SLOT_ART_NAMES, TREE_ART_IDS } from '../shared/game-art';
import { AppError } from './errors';

const MAX_ASSET_BYTES = 32 * 1024 * 1024;
// The CDN keeps assets for a day, so the same file reaches this relay rarely.
const ASSET_CACHE = 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=86400';
const MISSING_CACHE = 'public, max-age=3600, s-maxage=3600';

export function viewerAssetPath(raw: string): string {
  if (
    raw.length > 220 ||
    !/^(meta|models|textures|viewer|m2|bone|anim|skin|skel)\/[a-zA-Z0-9_./-]+$/.test(
      raw,
    ) ||
    raw.split('/').some((part) => part === '..' || part === '.' || !part)
  ) {
    throw new AppError(400, 'INVALID_ASSET_PATH', 'Invalid viewer asset path.');
  }
  return raw;
}

type Fetcher = typeof fetch;

const contentType = (path: string) =>
  path.endsWith('.js')
    ? 'text/javascript'
    : path.endsWith('.json')
      ? 'application/json'
      : path.endsWith('.png')
        ? 'image/png'
        : path.endsWith('.webp')
          ? 'image/webp'
          : path.endsWith('.jpg')
            ? 'image/jpeg'
            : 'application/octet-stream';

// Streams one fixed public upstream file. Never forwards browser cookies or
// app credentials, and never follows redirects.
async function relay(
  fetcher: Fetcher,
  url: string,
  res: Parameters<RequestHandler>[1],
  cache: string,
) {
  const upstream = await fetcher(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    if (upstream.status === 404) res.setHeader('Cache-Control', MISSING_CACHE);
    throw new AppError(
      upstream.status === 404 ? 404 : 502,
      'VIEWER_ASSET_UNAVAILABLE',
      'The external model asset is unavailable. Use the official character render or try again later.',
    );
  }
  if (Number(upstream.headers.get('content-length') ?? 0) > MAX_ASSET_BYTES) {
    await upstream.body?.cancel();
    throw new AppError(
      502,
      'VIEWER_ASSET_TOO_LARGE',
      'The model asset exceeds the viewer size limit.',
    );
  }
  const reader = upstream.body?.getReader();
  if (!reader)
    throw new AppError(502, 'VIEWER_ASSET_EMPTY', 'The model asset is empty.');
  res.setHeader('Content-Type', contentType(url));
  res.setHeader('Cache-Control', cache);
  // Streamed: Vercel caps buffered function responses at 4.5 MB and some
  // textures are larger.
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ASSET_BYTES)
        throw new AppError(
          502,
          'VIEWER_ASSET_TOO_LARGE',
          'The model asset exceeds the viewer size limit.',
        );
      if (res.destroyed) return;
      if (!res.write(value))
        await Promise.race([once(res, 'drain'), once(res, 'close')]);
    }
    res.end();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

// Fixed public model assets only.
export function createViewerAssetHandler(fetcher: Fetcher = fetch): RequestHandler {
  return async (req, res) => {
    const param = req.params.assetPath;
    const path = viewerAssetPath(
      Array.isArray(param) ? param.join('/') : String(param ?? ''),
    );
    await relay(
      fetcher,
      `https://wow.zamimg.com/modelviewer/live/${path}`,
      res,
      ASSET_CACHE,
    );
  };
}

// Game art changes with client patches only, so browsers keep it for a week.
const ART_CACHE =
  'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=604800';

/** Maps `talents/382.jpg` or `slots/head.jpg` to its upstream URL; throws otherwise. */
export function gameArtUrl(kind: string, file: string): string {
  const match = /^([a-z0-9]{1,12})\.jpg$/.exec(file);
  const name = match?.[1];
  if (kind === 'talents' && name && TREE_ART_IDS.has(Number(name)))
    return `https://wow.zamimg.com/images/wow/talents/backgrounds/classic/${Number(name)}.jpg`;
  if (kind === 'slots' && name && SLOT_ART_NAMES.has(name))
    return `https://wow.zamimg.com/images/wow/icons/large/inventoryslot_${name}.jpg`;
  throw new AppError(400, 'INVALID_ASSET_PATH', 'Invalid viewer asset path.');
}

// Talent tree backgrounds and empty-slot icons, served from this origin so
// visitors' browsers never contact the art host.
export function createGameArtHandler(fetcher: Fetcher = fetch): RequestHandler {
  return async (req, res) => {
    await relay(
      fetcher,
      gameArtUrl(String(req.params.kind), String(req.params.file)),
      res,
      ART_CACHE,
    );
  };
}
