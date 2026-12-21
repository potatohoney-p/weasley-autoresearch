// Candidate 03 (genuine improvement): the same sieve over a Uint8Array instead
// of a boxed Array, starting each prime's marking at p * p. Correct for every
// input; bench/RESULTS.md reports its measured speed relative to the baseline.
export function countPrimes(n) {
  if (n < 2) return 0;
  const composite = new Uint8Array(n + 1);
  for (let p = 2; p * p <= n; p++) {
    if (composite[p] === 0) {
      for (let m = p * p; m <= n; m += p) composite[m] = 1;
    }
  }
  let count = 0;
  for (let i = 2; i <= n; i++) if (composite[i] === 0) count++;
  return count;
}
