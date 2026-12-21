// Correctness suite of the scripted target project (run by .auto/checks.sh).
// It compares countPrimes with independent reference implementations on every
// n from 0 to 3000, on 20 seeded random sizes, and on published values of pi(n).
import { countPrimes } from "../src/primes.mjs";

const SEED = 20261221;
let failures = 0;
function expectEqual(n, actual, expected) {
  if (actual !== expected) {
    failures++;
    if (failures <= 5) console.error(`countPrimes(${n}) = ${actual}, expected ${expected}`);
  }
}

function isPrime(k) {
  if (k < 2) return false;
  for (let d = 2; d * d <= k; d++) if (k % d === 0) return false;
  return true;
}
let running = 0;
for (let n = 0; n <= 3000; n++) {
  if (isPrime(n)) running++;
  expectEqual(n, countPrimes(n), running);
}

function referenceCount(n) {
  const flags = Array.from({ length: n + 1 }, () => true);
  let count = 0;
  for (let i = 2; i <= n; i++) {
    if (!flags[i]) continue;
    count++;
    for (let j = i * 2; j <= n; j += i) flags[j] = false;
  }
  return count;
}
let state = SEED >>> 0;
function nextRandom() { // xorshift32
  state ^= state << 13; state >>>= 0;
  state ^= state >>> 17;
  state ^= state << 5; state >>>= 0;
  return state;
}
for (let i = 0; i < 20; i++) {
  const n = 3001 + (nextRandom() % 300_000);
  expectEqual(n, countPrimes(n), referenceCount(n));
}

const PUBLISHED = [[100_000, 9_592], [1_000_000, 78_498], [1_048_576, 82_025], [10_000_000, 664_579]];
for (const [n, expected] of PUBLISHED) expectEqual(n, countPrimes(n), expected);

if (failures > 0) {
  console.error(`${failures} correctness check(s) failed`);
  process.exit(1);
}
console.error("correctness suite passed");
