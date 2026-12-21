// Candidate 04 (regression): removes the "is p still unmarked?" branch to make
// the outer loop branch-free. The result stays correct, but every composite p
// now crosses out its multiples again, so the sieve does far more work.
export function countPrimes(n) {
  if (n < 2) return 0;
  const composite = new Uint8Array(n + 1);
  for (let p = 2; p * p <= n; p++) {
    for (let m = p * p; m <= n; m += p) composite[m] = 1;
  }
  let count = 0;
  for (let i = 2; i <= n; i++) if (composite[i] === 0) count++;
  return count;
}
