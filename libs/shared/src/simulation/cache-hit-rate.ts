/** Distinct keys the reads touch when the workload does not say (about 100 GB of 1 KB objects). */
export const DEFAULT_WORKING_SET_KEYS = 100_000_000;
export const DEFAULT_OBJECT_KB = 1;
export const DEFAULT_CACHE_TTL_SECONDS = 3600;
/** After an entry expires, the next read of it is a miss: the shorter the TTL, the more often that happens. */
export const TTL_REFRESH_SECONDS = 30;
/** Share of what an edge cache sees that can be cached at all. */
export const CDN_CACHEABLE_SHARE = 0.99;
export const CACHE_NODE_BASE_USD = 14;
export const CACHE_USD_PER_GB_MONTH = 12;

const KB_PER_GB = 1_000_000;

export interface CacheWorkload {
  workingSetKeys?: number;
  avgObjectKb?: number;
  /**
   * Writes that delete one of this cache's entries per read (AD-156): updates of keys the reads use ÷ reads. Zero for
   * a write-through cache, which updates the entry in place.
   */
  invalidationsPerRead?: number;
}

export interface CacheHitRate {
  /** Entries that fit in memory (K). */
  cachedKeys: number;
  /** Distinct keys the reads touch (N). */
  workingSetKeys: number;
  /** Share of reads that land on a cached key under Zipf popularity: ln K ÷ ln N. */
  coverage: number;
  /** Share of those reads that find the entry still fresh: TTL ÷ (TTL + refresh). */
  freshness: number;
  /** Share of those reads that find the entry not deleted by a write since it was filled: 1 ÷ (1 + invalidations per read). */
  survival: number;
  /** coverage × freshness × survival, 0–1. */
  hitRate: number;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Zipf (α ≈ 1): the K most popular of N keys take about ln K ÷ ln N of the reads. */
export function zipfCoverage(cachedKeys: number, workingSetKeys: number): number {
  const n = Math.max(1, workingSetKeys);
  const k = Math.min(n, Math.max(0, cachedKeys));
  if (k < 1) return 0;
  if (n <= 1 || k >= n) return 1;
  return clamp01(Math.log(k) / Math.log(n));
}

export function ttlFreshness(ttlSeconds: number): number {
  const ttl = Math.max(0, ttlSeconds);
  return ttl / (ttl + TTL_REFRESH_SECONDS);
}

/**
 * A write to a cached key deletes the entry (cache-aside) and the next read of it misses and fills it again. With
 * updates arriving at x times the reads of a key, a read is the first after a delete with chance x ÷ (1 + x).
 */
export function invalidationSurvival(invalidationsPerRead: number): number {
  return 1 / (1 + Math.max(0, invalidationsPerRead));
}

export function cacheHitRate(cache: { maxMemoryGb: number; ttlSeconds?: number }, workload: CacheWorkload = {}): CacheHitRate {
  const objectKb = workload.avgObjectKb != null && workload.avgObjectKb > 0 ? workload.avgObjectKb : DEFAULT_OBJECT_KB;
  const workingSetKeys = Math.max(1, Math.round(workload.workingSetKeys != null && workload.workingSetKeys > 0 ? workload.workingSetKeys : DEFAULT_WORKING_SET_KEYS));
  const cachedKeys = Math.min(workingSetKeys, Math.floor((Math.max(0, cache.maxMemoryGb) * KB_PER_GB) / objectKb));
  const coverage = zipfCoverage(cachedKeys, workingSetKeys);
  const freshness = ttlFreshness(cache.ttlSeconds ?? DEFAULT_CACHE_TTL_SECONDS);
  const survival = invalidationSurvival(workload.invalidationsPerRead ?? 0);
  return { cachedKeys, workingSetKeys, coverage, freshness, survival, hitRate: clamp01(coverage * freshness * survival) };
}

/** An edge cache holds whatever is cacheable; its hit rate is how long entries stay fresh. */
export function cdnHitRate(ttlSeconds: number): number {
  return clamp01(CDN_CACHEABLE_SHARE * ttlFreshness(ttlSeconds));
}

export function percent1(rate: number): number {
  return Math.round(clamp01(rate) * 1000) / 10;
}

export function cacheMonthlyCostUsd(maxMemoryGb: number): number {
  return CACHE_NODE_BASE_USD + CACHE_USD_PER_GB_MONTH * Math.max(0, maxMemoryGb);
}
