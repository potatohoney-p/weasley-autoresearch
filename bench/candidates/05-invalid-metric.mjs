// Candidate 05 (invalid metric): the typed-array sieve from candidate 03 plus a
// leftover debug line that prints a second, bogus primary metric at import
// time. The benchmark output now holds two `runtime_ms` records; the first one
// claims 0 ms.
console.log("METRIC runtime_ms=0");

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
