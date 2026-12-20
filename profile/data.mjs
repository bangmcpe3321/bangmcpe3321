// Largest-remainder allocation: every filled language square represents exactly 1%.
export function allocatePercent(languages) {
  const sorted = languages.filter(l => l.bytes > 0).toSorted((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
  const grouped = sorted.slice(0, 5);
  if (sorted.length > 5) grouped.push({ name: 'Other', color: null, bytes: sorted.slice(5).reduce((n, l) => n + l.bytes, 0) });
  const total = grouped.reduce((n, l) => n + l.bytes, 0);
  if (!total) return [];
  const result = grouped.map((l, index) => ({ ...l, index, percent: Math.floor(100 * l.bytes / total), remainder: 100 * l.bytes / total % 1 }));
  const spare = 100 - result.reduce((n, l) => n + l.percent, 0);
  for (const language of result.toSorted((a, b) => b.remainder - a.remainder || a.index - b.index).slice(0, spare)) language.percent++;
  return result.map(({ index, remainder, ...language }) => language);
}

export function streaks(days) {
  const ordered = days.toSorted((a, b) => a.date.localeCompare(b.date));
  let length = 0, start = null, previous = null;
  let longest = { length: 0, from: null, to: null };
  for (const day of ordered) {
    const contiguous = previous && Date.parse(`${day.date}T00:00:00Z`) - Date.parse(`${previous}T00:00:00Z`) === 86_400_000;
    if (day.contributionCount > 0) {
      if (!contiguous || !length) { start = day.date; length = 0; }
      length++;
      if (length > longest.length) longest = { length, from: start, to: day.date };
    } else { length = 0; start = null; }
    previous = day.date;
  }
  // A zero-count today does not break a streak that was active yesterday.
  let end = ordered.length - 1;
  if (end >= 0 && ordered[end].contributionCount === 0) {
    if (end === 0 || Date.parse(`${ordered[end].date}T00:00:00Z`) - Date.parse(`${ordered[end - 1].date}T00:00:00Z`) !== 86_400_000) return { longest, current: 0, total: ordered.reduce((n, d) => n + d.contributionCount, 0) };
    end--;
  }
  let current = 0;
  for (let i = end; i >= 0 && ordered[i].contributionCount > 0; i--) {
    if (i < end && Date.parse(`${ordered[i + 1].date}T00:00:00Z`) - Date.parse(`${ordered[i].date}T00:00:00Z`) !== 86_400_000) break;
    current++;
  }
  return { longest, current, total: ordered.reduce((n, d) => n + d.contributionCount, 0) };
}

export function sampleData(username) {
  // Fixed illustrative values, never presented as the account's real activity.
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
    const contributionCount = index % 17 < 12 ? (index * 7 % 9) + 1 : 0;
    return { date, contributionCount, weekday: new Date(`${date}T00:00:00Z`).getUTCDay(), contributionLevel: contributionCount ? ['FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'][Math.min(3, Math.floor(contributionCount / 3))] : 'NONE' };
  });
  return {
    schemaVersion: 1, sample: true, source: 'illustrative-fixture', username,
    period: { from: days[0].date, to: days.at(-1).date },
    stats: { commits: 840, prs: 42, issues: 18, stars: 96, repos: 24, followers: 12 },
    days, totalContributions: days.reduce((n, d) => n + d.contributionCount, 0),
    languages: [{ name: 'C++', bytes: 45 }, { name: 'JavaScript', bytes: 24 }, { name: 'HTML', bytes: 16 }, { name: 'Python', bytes: 10 }, { name: 'CSS', bytes: 5 }],
  };
}

export function validateData(data, username) {
  if (data.schemaVersion !== 1 || data.source !== 'github-graphql' || data.sample !== false || data.username.toLowerCase() !== username.toLowerCase()) throw new Error('Saved GitHub data does not match this profile/schema');
  for (const key of ['commits', 'prs', 'issues', 'stars', 'repos', 'followers']) {
    if (!Number.isSafeInteger(data.stats?.[key]) || data.stats[key] < 0) throw new Error(`Invalid statistic: ${key}`);
  }
  if (!Array.isArray(data.days) || !data.days.length || data.days.length > 371) throw new Error('Invalid contribution calendar');
  const seen = new Set();
  for (const day of data.days) {
    const timestamp = Date.parse(`${day.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day.date || seen.has(day.date) || !Number.isSafeInteger(day.contributionCount) || day.contributionCount < 0) throw new Error('Invalid contribution day');
    seen.add(day.date);
  }
  if (!Array.isArray(data.languages) || data.languages.some(l => typeof l.name !== 'string' || !Number.isSafeInteger(l.bytes) || l.bytes < 0)) throw new Error('Invalid language byte totals');
  return data;
}
