// When to play the tour: all of it on the first run, only the new chapters after an
// update ("What's new"), nothing otherwise. Pure, so it is easy to test.

/** -1, 0 or 1, comparing "1.2.3"-style versions. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/**
 * @param chapters  [{ id, since }]  since = app version that brought the feature
 * @param lastSeen  version the user last ran the tour or What's new on, or null (never)
 * @param current   this app's version
 * @returns { mode: 'tour' | 'new', chapters } or null when there is nothing to show
 */
export function whatToShow(chapters, lastSeen, current) {
  if (!lastSeen) return { mode: 'tour', chapters };
  if (compareVersions(current, lastSeen) <= 0) return null;
  const fresh = chapters.filter((c) => compareVersions(c.since, lastSeen) > 0 && compareVersions(c.since, current) <= 0);
  return fresh.length ? { mode: 'new', chapters: fresh } : null;
}
