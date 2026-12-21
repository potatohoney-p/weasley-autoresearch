// Tuning benchmark of the scripted target project. The optimization loop sees
// only this workload. It times CALLS calls of countPrimes(N) inside one
// process and reports the fastest call, after checking the answer.
import { countPrimes } from "../src/primes.mjs";

const N = 10_000_000;
const EXPECTED = 664_579; // pi(10^7)
const CALLS = 7;

let best = Infinity;
let result;
for (let call = 0; call < CALLS; call++) {
  const started = performance.now();
  result = countPrimes(N);
  const elapsed = performance.now() - started;
  if (elapsed < best) best = elapsed;
}
if (result !== EXPECTED) {
  console.error(`countPrimes(${N}) returned ${result}, expected ${EXPECTED}`);
  process.exit(1);
}
console.log(`METRIC runtime_ms=${best.toFixed(4)}`);
