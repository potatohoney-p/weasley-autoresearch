// Candidate 07 (flat): candidate 03 with renamed variables and no other change.
// Any measured difference from candidate 03 is measurement noise.
export function countPrimes(limit) {
  if (limit < 2) return 0;
  const marked = new Uint8Array(limit + 1);
  for (let base = 2; base * base <= limit; base++) {
    if (marked[base] === 0) {
      for (let multiple = base * base; multiple <= limit; multiple += base) marked[multiple] = 1;
    }
  }
  let primes = 0;
  for (let value = 2; value <= limit; value++) if (marked[value] === 0) primes++;
  return primes;
}
