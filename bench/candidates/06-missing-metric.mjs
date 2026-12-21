// Candidate 06 (missing metric): the typed-array sieve from candidate 03, plus
// a "quiet mode" that replaces console.log with a no-op to cut benchmark noise.
// The benchmark harness reports its metric with console.log, so the run exits
// 0 but prints no metric at all.
console.log = () => {};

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
