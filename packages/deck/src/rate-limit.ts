export interface RateLimitOptions {
  capacity: number;
  refillPerSecond: number;
  now?: () => number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

interface Bucket {
  tokens: number;
  updatedAt: number;
}

export class RateLimiter {
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly now: () => number;
  private readonly buckets = new Map<string, Bucket>();

  constructor(options: RateLimitOptions) {
    this.capacity = Math.max(1, options.capacity);
    this.refillPerSecond = Math.max(0, options.refillPerSecond);
    this.now = options.now ?? Date.now;
  }

  take(key: string, cost = 1): RateLimitResult {
    const now = this.now();
    const existing = this.buckets.get(key);
    const bucket = this.refill(existing, now);

    if (bucket.tokens >= cost) {
      bucket.tokens -= cost;
      this.buckets.set(key, bucket);
      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens),
        retryAfterMs: 0,
      };
    }

    this.buckets.set(key, bucket);
    return this.rejected(bucket, cost);
  }

  /**
   * Reports whether a key has budget left without consuming any of it.
   * Callers use this to reject an exhausted key before doing expensive work,
   * then debit with `take` only when the attempt should count against the limit.
   */
  peek(key: string, cost = 1): RateLimitResult {
    const now = this.now();
    const bucket = this.refill(this.buckets.get(key), now);

    if (bucket.tokens >= cost) {
      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens - cost),
        retryAfterMs: 0,
      };
    }
    return this.rejected(bucket, cost);
  }

  private refill(existing: Bucket | undefined, now: number): Bucket {
    if (!existing) return { tokens: this.capacity, updatedAt: now };
    const elapsedSeconds = Math.max(0, now - existing.updatedAt) / 1000;
    return {
      tokens: Math.min(
        this.capacity,
        existing.tokens + elapsedSeconds * this.refillPerSecond,
      ),
      updatedAt: now,
    };
  }

  private rejected(bucket: Bucket, cost: number): RateLimitResult {
    const missing = cost - bucket.tokens;
    const retryAfterMs =
      this.refillPerSecond > 0
        ? Math.ceil((missing / this.refillPerSecond) * 1000)
        : 60_000;
    return {
      allowed: false,
      remaining: Math.floor(bucket.tokens),
      retryAfterMs,
    };
  }

  reset(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }
}
