interface Bucket {
  count: number
  expiresAt: number
  lastHitAt: number
}

const buckets = new Map<string, Bucket>()

// Keys can be client-influenced (IP, identifier digest), so the map is swept once it
// grows past this size to keep memory bounded under a rotation attack.
const MAX_BUCKETS = 10_000

function sweepExpired(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.expiresAt < now) buckets.delete(key)
  }
  // Map preserves insertion order: if every bucket is still live, drop the oldest so the
  // store stays bounded (availability under key churn is preferred over strictness here).
  if (buckets.size >= MAX_BUCKETS) {
    const oldest = buckets.keys().next().value
    if (oldest !== undefined) buckets.delete(oldest)
  }
}

function freshBucket(now: number, windowMs: number): Bucket {
  if (buckets.size >= MAX_BUCKETS) sweepExpired(now)
  return { count: 0, expiresAt: now + windowMs, lastHitAt: now }
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterMs: number
}

/** Fixed-window counter: every call records one attempt. */
export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now()
  let bucket = buckets.get(key)
  if (!bucket || bucket.expiresAt < now) {
    bucket = freshBucket(now, windowMs)
    bucket.count = 1
    buckets.set(key, bucket)
    return { allowed: true, remaining: limit - 1, retryAfterMs: 0 }
  }
  if (bucket.count >= limit) {
    return { allowed: false, remaining: 0, retryAfterMs: bucket.expiresAt - now }
  }
  bucket.count += 1
  bucket.lastHitAt = now
  return { allowed: true, remaining: limit - bucket.count, retryAfterMs: 0 }
}

/** Forget a bucket, e.g. after a successful authentication. */
export function resetRateLimit(key: string) {
  buckets.delete(key)
}

/** Waiting time imposed after the n-th consecutive failure (0 for the first two). */
export function failureBackoffMs(failures: number): number {
  if (failures < 3) return 0
  return Math.min(2 ** (failures - 2), 256) * 1000
}

/**
 * Record a failed attempt and return how long the caller must wait before another attempt
 * is accepted. Back-off grows with consecutive failures instead of locking the key out for a
 * fixed window, so an attacker cannot use the throttle to keep a legitimate user out for long.
 */
export function recordFailure(key: string, windowMs: number): number {
  const now = Date.now()
  let bucket = buckets.get(key)
  if (!bucket || bucket.expiresAt < now) {
    bucket = freshBucket(now, windowMs)
    buckets.set(key, bucket)
  }
  bucket.count += 1
  bucket.lastHitAt = now
  return failureBackoffMs(bucket.count)
}

/** Remaining wait before the next attempt for `key` is accepted (0 when allowed). */
export function remainingFailureWaitMs(key: string): number {
  const now = Date.now()
  const bucket = buckets.get(key)
  if (!bucket || bucket.expiresAt < now) return 0
  return Math.max(0, bucket.lastHitAt + failureBackoffMs(bucket.count) - now)
}

export function clearRateLimits() {
  buckets.clear()
}
