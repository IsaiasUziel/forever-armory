import { createHash } from 'node:crypto';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api';
import { characterKey } from '../shared/character-path';
import type { Character, Region, TopSearch } from '../shared/types';
import type { RecordGuideQuality } from './guide-quality';
import type { SharedStore } from './rate-limit';

const DAY_MS = 86_400_000;
// Convex answers in tens of milliseconds. Past this, the page goes on without it.
const TIMEOUT_MS = 2500;

/** Lasting storage. Every call may fail; callers decide what that costs. */
export interface Persistence {
  saveCharacter(character: Character): Promise<void>;
  /** True when this counted as a new search. */
  recordSearch(
    target: { region: Region; name: string; surname: string },
    visitor: string,
  ): Promise<boolean>;
  topSearches(): Promise<TopSearch[]>;
  similarCharacters(target: {
    region: Region;
    name: string;
    surname: string;
  }): Promise<TopSearch[]>;
  recordGuideQuality: RecordGuideQuality;
  /** Stores plans as JSON. */
  guides: SharedStore;
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error('Convex did not answer in time')),
        TIMEOUT_MS,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

export function convexPersistence(env: NodeJS.ProcessEnv): Persistence | undefined {
  const url = env.CONVEX_URL;
  const secret = env.ARMORY_SERVER_SECRET;
  if (!url || !secret) return undefined;
  const client = new ConvexHttpClient(url);
  return {
    async saveCharacter(character) {
      await withTimeout(
        client.mutation(
          api.searches.saveCharacter,
          {
            secret,
            character: {
              key: characterKey(character),
              region: character.region,
              name: character.name,
              surname: character.surname,
              level: character.level,
              className: character.class,
              race: character.race,
              faction: character.faction,
              ...(character.media.avatar ? { avatar: character.media.avatar } : {}),
            },
          },
          { skipQueue: true },
        ),
      );
    },
    async recordSearch(target, visitor) {
      const key = characterKey(target);
      const day = Math.floor(Date.now() / DAY_MS);
      // Visitor keys are already salted hashes; this one also hides which
      // character a visitor looked at.
      const visitKey = createHash('sha256')
        .update(`${visitor}|${key}|${day}`)
        .digest('hex');
      return withTimeout(
        client.mutation(
          api.searches.record,
          { secret, characterKey: key, visitKey, day },
          { skipQueue: true },
        ),
      );
    },
    async recordGuideQuality(record) {
      await withTimeout(
        client.mutation(api.guideStats.record, { secret, ...record }, { skipQueue: true }),
      );
    },
    topSearches: () => withTimeout(client.query(api.searches.top, {})),
    similarCharacters: ({ region, name, surname }) =>
      withTimeout(client.query(api.searches.similar, { secret, region, name, surname })),
    guides: {
      async get(key) {
        const stored = await withTimeout(
          client.query(api.guides.get, { secret, key }),
        );
        return stored === null ? undefined : JSON.parse(stored);
      },
      async set(key, value, ttlSeconds) {
        await withTimeout(
          client.mutation(
            api.guides.put,
            { secret, key, guide: JSON.stringify(value), ttlSeconds },
            { skipQueue: true },
          ),
        );
      },
    },
  };
}
