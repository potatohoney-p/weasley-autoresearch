// Candidate 08 (genuine improvement): an odd-only sieve. Even numbers above 2
// are never stored, which halves the memory the sieve touches. Correct for
// every input; bench/RESULTS.md reports its measured speed against candidate 03.
export function countPrimes(n) {
  if (n < 2) return 0;
  if (n < 3) return 1;
  const size = (n - 1) >> 1; // index i stands for the odd number 2i + 1
  const composite = new Uint8Array(size + 1);
  for (let i = 1; (2 * i + 1) * (2 * i + 1) <= n; i++) {
    if (composite[i] === 0) {
      const p = 2 * i + 1;
      for (let m = (p * p - 1) >> 1; m <= size; m += p) composite[m] = 1;
    }
  }
  let count = 1; // the prime 2
  for (let i = 1; i <= size; i++) if (composite[i] === 0) count++;
  return count;
}
