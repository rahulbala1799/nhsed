type Bucket = { fails: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 8;

export function loginBlocked(key: string): boolean {
  const bucket = buckets.get(key);
  if (!bucket) return false;
  if (bucket.resetAt < Date.now()) {
    buckets.delete(key);
    return false;
  }
  return bucket.fails >= MAX_FAILS;
}

export function recordLoginFailure(key: string): void {
  const current = buckets.get(key);
  if (!current || current.resetAt < Date.now()) {
    buckets.set(key, { fails: 1, resetAt: Date.now() + WINDOW_MS });
    return;
  }
  current.fails += 1;
}

export function clearLoginFailures(key: string): void {
  buckets.delete(key);
}
