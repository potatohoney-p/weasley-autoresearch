// Candidate 02 (timeout): a correct and fast odd-only sieve that also starts a
// periodic "progress" timer at import time and never clears it. The benchmark
// prints its metric, but the process never exits, so every run of it hangs
// until something kills it.
const progressTimer = setInterval(() => {}, 1000);
void progressTimer;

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
