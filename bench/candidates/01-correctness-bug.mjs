// Candidate 01 (correctness failure): typed-array sieve with an off-by-one in
// the outer loop (`p * p < n` instead of `p * p <= n`). When n is the square of
// a prime, n itself is never crossed out and is counted as a prime. The tuning
// size (10,000,000) is not a prime square, so the tuning benchmark's own result
// check passes and the reported time looks like a large win. The correctness
// suite covers small prime squares (9, 25, 49, ...) and fails.
export function countPrimes(n) {
  if (n < 2) return 0;
  const composite = new Uint8Array(n + 1);
  for (let p = 2; p * p < n; p++) {
    if (composite[p] === 0) {
      for (let m = p * p; m <= n; m += p) composite[m] = 1;
    }
  }
  let count = 0;
  for (let i = 2; i <= n; i++) if (composite[i] === 0) count++;
  return count;
}
