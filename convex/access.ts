import { v } from 'convex/values';

export const serverSecret = v.string();

/** Only the armory's own server knows this secret. */
export function assertServer(secret: string) {
  const expected = process.env.ARMORY_SERVER_SECRET;
  if (!expected || secret.length !== expected.length || secret !== expected)
    throw new Error('Unauthorized');
}
