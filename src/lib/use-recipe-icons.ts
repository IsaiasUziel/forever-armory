import { useEffect, useState } from 'react';
import type { Region } from '../../shared/types';
import { request } from './api';

// The server takes at most 80 ids per call.
const CHUNK = 80;
const known = new Map<string, string | null>();

/**
 * Icons of the given recipes, fetched once `enabled` turns true. Missing or
 * failed icons stay absent, and the list keeps its placeholders.
 */
export function useRecipeIcons(
  region: Region,
  ids: number[],
  enabled: boolean,
): Record<number, string> {
  const [, setVersion] = useState(0);
  const key = ids.join(',');
  useEffect(() => {
    if (!enabled) return;
    const missing = [...new Set(ids)]
      .filter((id) => !known.has(`${region}:${id}`))
      .sort((a, b) => a - b);
    if (!missing.length) return;
    const controller = new AbortController();
    for (let start = 0; start < missing.length; start += CHUNK) {
      const chunk = missing.slice(start, start + CHUNK);
      request<{ icons: Record<string, string>; incomplete?: boolean }>(
        `/api/recipe-icons?${new URLSearchParams({ region, ids: chunk.join(',') })}`,
        { signal: controller.signal },
      )
        .then(({ data }) => {
          for (const id of chunk)
            if (data.icons[id] || !data.incomplete)
              known.set(`${region}:${id}`, data.icons[id] ?? null);
          setVersion((value) => value + 1);
        })
        .catch(() => undefined);
    }
    return () => controller.abort();
    // `key` stands for `ids`, which callers rebuild on every render.
  }, [enabled, region, key]);
  const icons: Record<number, string> = {};
  for (const id of ids) {
    const icon = known.get(`${region}:${id}`);
    if (icon) icons[id] = icon;
  }
  return icons;
}
