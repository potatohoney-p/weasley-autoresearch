// Candidate 00 (baseline): sieve of Eratosthenes over a plain JavaScript Array.
// This is the code the loop starts from. It is correct but stores one boxed
// boolean per number, which makes it slower than a typed-array sieve.
export function countPrimes(n) {
  if (n < 2) return 0;
  const composite = new Array(n + 1).fill(false);
  let count = 0;
  for (let i = 2; i <= n; i++) {
    if (!composite[i]) {
      count++;
      for (let j = i * i; j <= n; j += i) composite[j] = true;
    }
  }
  return count;
}
