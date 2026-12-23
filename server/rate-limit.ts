import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';
import type { Request, RequestHandler, Response } from 'express';
import { AppError } from './errors';

/** Key-value store shared between server instances. Best effort by design. */
export interface SharedStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
}

export interface LimitRule {
  name: string;
  limit: number;
  windowSeconds: number;
  /** Counts every caller together instead of one bucket per client. */
  global?: boolean;
  /** Also counts across server instances. Keep off for cheap, chatty routes. */
  shared?: boolean;
  message?: string;
}

/** What a caller still has in the current window. */
export interface LimitStatus {
  remaining: number;
  resetSeconds: number;
}

const MAX_BUCKETS = 10_000;

/**
 * Fixed-window counter. The in-process count is exact and taken synchronously,
 * so a burst on one instance cannot slip through. The shared count extends the
 * window across instances; its store has no atomic increment, so it can
 * undercount under concurrency and must not be the only protection.
 */
export class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private store?: SharedStore,
    private now: () => number = Date.now,
  ) {}

  async consume(rule: LimitRule, client: string): Promise<LimitStatus> {
    const { key, resetAt, now } = this.windowFor(rule, client);
    const bucket = this.buckets.get(key) ?? { count: 0, resetAt };
    const local = ++bucket.count;
    this.buckets.set(key, bucket);
    if (this.buckets.size > MAX_BUCKETS) this.prune(now);
    if (local > rule.limit) throw this.limited(rule, resetAt, now);

    const ttl = Math.max(1, Math.ceil((resetAt - now) / 1000));
    const status = (count: number): LimitStatus => ({
      remaining: Math.max(0, rule.limit - count),
      resetSeconds: ttl,
    });
    if (!rule.shared || !this.store) return status(local);
    try {
      const stored = await this.store.get(key);
      const others = typeof stored === 'number' ? stored : 0;
      const count = Math.max(others + 1, local);
      if (count > rule.limit) {
        bucket.count = Math.max(bucket.count, count);
        throw this.limited(rule, resetAt, now);
      }
      await this.store.set(key, count, ttl);
      return status(count);
    } catch (error) {
      if (error instanceof AppError) throw error;
      console.warn('rate-limit store unavailable');
      return status(local);
    }
  }

  async refund(rule: LimitRule, client: string): Promise<void> {
    const { key, resetAt, now } = this.windowFor(rule, client);
    const bucket = this.buckets.get(key);
    if (bucket) bucket.count = Math.max(0, bucket.count - 1);
    if (!rule.shared || !this.store) return;
    try {
      const stored = await this.store.get(key);
      if (typeof stored === 'number' && stored > 0)
        await this.store.set(
          key,
          stored - 1,
          Math.max(1, Math.ceil((resetAt - now) / 1000)),
        );
    } catch {
      console.warn('rate-limit store unavailable');
    }
  }

  private windowFor(rule: LimitRule, client: string) {
    const windowMs = rule.windowSeconds * 1000;
    const now = this.now();
    const window = Math.floor(now / windowMs);
    return {
      key: `rl:${rule.name}:${rule.global ? 'all' : client}:${window}`,
      resetAt: (window + 1) * windowMs,
      now,
    };
  }

  private limited(rule: LimitRule, resetAt: number, now: number) {
    const seconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
    const wait =
      seconds < 90
        ? `${seconds} seconds`
        : seconds < 5400
          ? `${Math.ceil(seconds / 60)} minutes`
          : `${Math.ceil(seconds / 3600)} hours`;
    return new AppError(
      429,
      'RATE_LIMITED',
      `${rule.message ?? 'Too many requests.'} Try again in about ${wait}.`,
      seconds,
      rule.name,
    );
  }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets)
      if (bucket.resetAt <= now) this.buckets.delete(key);
    while (this.buckets.size > MAX_BUCKETS)
      this.buckets.delete(this.buckets.keys().next().value!);
  }
}

/**
 * Pseudonymous client bucket. Proxy headers are only trusted on Vercel, which
 * overwrites them; elsewhere they are attacker-controlled. IPv6 clients are
 * grouped by /64, the smallest block a single subscriber usually controls.
 */
export function clientKey(req: Request, env: NodeJS.ProcessEnv): string {
  const header = env.VERCEL ? req.headers['x-real-ip'] : undefined;
  const raw =
    (Array.isArray(header) ? header[0] : header) ??
    req.socket?.remoteAddress ??
    'unknown';
  return createHash('sha256')
    .update(`${env.BLIZZARD_CLIENT_SECRET ?? ''}|${ipBlock(raw.trim())}`)
    .digest('hex')
    .slice(0, 24);
}

export function ipBlock(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!isIPv6(ip)) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/** Spends every rule and returns the caller's tightest remaining allowance. */
export async function consumeAll(
  limiter: RateLimiter,
  client: string,
  rules: LimitRule[],
): Promise<LimitStatus | undefined> {
  let tightest: LimitStatus | undefined;
  for (const rule of rules) {
    const status = await limiter.consume(rule, client);
    if (!rule.global && (!tightest || status.remaining < tightest.remaining))
      tightest = status;
  }
  return tightest;
}

export function rateLimit(
  limiter: RateLimiter,
  env: NodeJS.ProcessEnv,
  ...rules: LimitRule[]
): RequestHandler {
  return async (req: Request, _res: Response, next) => {
    await consumeAll(limiter, clientKey(req, env), rules);
    next();
  };
}
