// Trusted reference for the holdout evaluation. It lives outside the scripted
// target repository, so no candidate can change it.
export function referenceCountPrimes(n) {
  if (n < 2) return 0;
  const composite = new Uint8Array(n + 1);
  for (let p = 2; p * p <= n; p++) {
    if (composite[p] === 0) for (let m = p * p; m <= n; m += p) composite[m] = 1;
  }
  let count = 0;
  for (let i = 2; i <= n; i++) if (composite[i] === 0) count++;
  return count;
}

// Holdout sizes differ from the tuning size (10,000,000). 10,004,569 is
// 3163^2, the square of a prime: an edge case the tuning size does not cover.
export const HOLDOUT_SIZES = [3_000_000, 10_004_569, 16_000_000];
export const HOLDOUT_CALLS = 3;
