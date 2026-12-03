import { once } from 'node:events';
import type { RequestHandler } from 'express';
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

// Fixed public model assets only. Never forward browser cookies or app credentials.
export function createViewerAssetHandler(
  fetcher: typeof fetch = fetch,
): RequestHandler {
  return async (req, res) => {
    const param = req.params.assetPath;
    const path = viewerAssetPath(
      Array.isArray(param) ? param.join('/') : String(param ?? ''),
    );
    const upstream = await fetcher(
      `https://wow.zamimg.com/modelviewer/live/${path}`,
      {
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      },
    );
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
      throw new AppError(
        502,
        'VIEWER_ASSET_EMPTY',
        'The model asset is empty.',
      );
    const type = path.endsWith('.js')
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
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', ASSET_CACHE);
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
  };
}
