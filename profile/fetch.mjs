import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { validateData } from './data.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await readFile(path.join(root, 'profile/config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set; skipping fetch. Rendering uses labelled SAMPLE data when no saved data exists.');
  process.exit(0);
}

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'hexa-profile-cards' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.errors?.length) throw new Error(`GitHub GraphQL: ${result.errors.map(e => e.message).join('; ')}`);
  if (!result.data?.user) throw new Error('GitHub user was not found');
  return result.data.user;
}

// Public-only contribution collection; never request private contribution totals.
const user = await graphql(`query($login: String!) {
  user(login: $login) {
    login url followers { totalCount }
    contributionsCollection {
      startedAt endedAt totalCommitContributions totalIssueContributions totalPullRequestContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel weekday } } }
    }
  }
}`, { login: config.username });

const repositories = [];
const cursors = new Set();
let cursor = null;
do {
  const page = await graphql(`query($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(first: 100, after: $cursor, privacy: PUBLIC, ownerAffiliations: OWNER, orderBy: {field: NAME, direction: ASC}) {
        nodes { name url isFork stargazerCount languages(first: 100, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } pageInfo { hasNextPage } } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`, { login: config.username, cursor });
  const connection = page.repositories;
  for (const repository of connection.nodes) {
    if (repository.languages.pageInfo.hasNextPage) throw new Error(`More than 100 languages in ${repository.name}; refusing incomplete byte totals`);
    repositories.push(repository);
  }
  cursor = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
  if (connection.pageInfo.hasNextPage && (!cursor || cursors.has(cursor))) throw new Error('GitHub returned an invalid repository cursor');
  if (cursor) cursors.add(cursor);
} while (cursor);

const languages = new Map();
for (const repository of repositories.filter(r => !r.isFork)) {
  for (const edge of repository.languages.edges) {
    const previous = languages.get(edge.node.name) ?? { name: edge.node.name, color: edge.node.color, bytes: 0 };
    previous.bytes += edge.size;
    languages.set(previous.name, previous);
  }
}
const collection = user.contributionsCollection;
const data = {
  schemaVersion: 1, source: 'github-graphql', sample: false, username: user.login,
  fetchedAt: new Date().toISOString(),
  period: { from: collection.startedAt, to: collection.endedAt },
  stats: {
    commits: collection.totalCommitContributions, prs: collection.totalPullRequestContributions,
    issues: collection.totalIssueContributions, stars: repositories.reduce((sum, r) => sum + r.stargazerCount, 0),
    repos: repositories.length, followers: user.followers.totalCount,
  },
  totalContributions: collection.contributionCalendar.totalContributions,
  days: collection.contributionCalendar.weeks.flatMap(w => w.contributionDays),
  languages: [...languages.values()].sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name)),
  scope: 'Public contributions in the returned period; stars/repos across owned public repositories; languages by bytes in owned non-fork public repositories.',
};
const directory = path.join(root, 'profile/data');
validateData(data, config.username);
await mkdir(directory, { recursive: true });
const temporary = path.join(directory, 'github.json.tmp');
await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
await rename(temporary, path.join(directory, 'github.json'));
console.log(`Saved public GitHub data for ${user.login}: ${data.days.length} calendar days, ${repositories.length} repositories.`);
