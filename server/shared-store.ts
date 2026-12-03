import { getCache } from '@vercel/functions';
import type { SharedStore } from './rate-limit';

/**
 * Vercel Runtime Cache: shared by the instances of a region and evictable at
 * any time. Enough for rate windows and short-lived guide reuse, not storage.
 */
export function runtimeStore(env: NodeJS.ProcessEnv): SharedStore | undefined {
  if (!env.VERCEL) return undefined;
  // Hobby shares one cache across the team's projects.
  const cache = getCache({ namespace: 'forever-armory' });
  return {
    get: (key) => cache.get(key),
    set: (key, value, ttlSeconds) => cache.set(key, value, { ttl: ttlSeconds }),
  };
}
