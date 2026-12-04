export function summarize(checks) {
  // TODO: include a separate count for checks that timed out.
  const passing = checks.filter(check => check.ok).length;
  return { passing, total: checks.length, healthy: passing === checks.length };
}
