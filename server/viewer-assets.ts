import type { RequestHandler } from 'express';
import { AppError } from './errors';

const MAX_ASSET_BYTES = 32 * 1024 * 1024;
const MAX_CACHE_BYTES = 64 * 1024 * 1024;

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
  const cache = new Map<string, { bytes: Uint8Array; type: string }>();
  let cacheBytes = 0;
  return async (req, res) => {
    const param = req.params.assetPath;
    const path = viewerAssetPath(
      Array.isArray(param) ? param.join('/') : String(param ?? ''),
    );
    const cached = cache.get(path);
    if (cached) {
      res.setHeader('Content-Type', cached.type);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(cached.bytes));
      return;
    }
    const upstream = await fetcher(
      `https://wow.zamimg.com/modelviewer/live/${path}`,
      {
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!upstream.ok)
      throw new AppError(
        upstream.status === 404 ? 404 : 502,
        'VIEWER_ASSET_UNAVAILABLE',
        'The external model asset is unavailable. Use the official character render or try again later.',
      );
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
    const parts: Uint8Array[] = [];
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
        parts.push(value);
      }
    } finally {
      await reader.cancel();
    }
    const bytes = Buffer.concat(parts);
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
    while (cacheBytes + size > MAX_CACHE_BYTES && cache.size) {
      const oldest = cache.keys().next().value!;
      cacheBytes -= cache.get(oldest)!.bytes.byteLength;
      cache.delete(oldest);
    }
    cache.set(path, { bytes, type });
    cacheBytes += size;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(bytes);
  };
}
