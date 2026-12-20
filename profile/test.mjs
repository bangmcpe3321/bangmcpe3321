import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdir, mkdtemp, copyFile, writeFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import sharp from 'sharp';
import { allocatePercent, streaks, validateData, sampleData } from './data.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
test('language squares sum to 100 without losing integer percentage units', () => {
  for (let n = 1; n <= 30; n++) {
    const result = allocatePercent(Array.from({ length: n }, (_, i) => ({ name: `Language ${i}`, bytes: (i + 1) ** 2 })));
    assert.equal(result.reduce((sum, l) => sum + l.percent, 0), 100);
    assert.ok(result.length <= 6);
    assert.ok(result.every(l => Number.isInteger(l.percent) && l.percent >= 0));
  }
  assert.deepEqual(allocatePercent([]), []);
});
test('streaks respect calendar gaps, zero days and yesterday’s active streak', () => {
  const day = (date, count) => ({ date, contributionCount: count });
  assert.deepEqual(streaks([day('2026-01-01', 2), day('2026-01-02', 1), day('2026-01-03', 0)]), { total: 3, current: 2, longest: { length: 2, from: '2026-01-01', to: '2026-01-02' } });
  assert.equal(streaks([day('2026-01-01', 1), day('2026-01-03', 1)]).longest.length, 1);
  assert.equal(streaks([day('2026-01-01', 1), day('2026-01-02', 0), day('2026-01-03', 0)]).current, 0);
  assert.equal(streaks([]).current, 0);
  assert.equal(streaks([day('2026-01-01', 1), day('2026-01-03', 0)]).current, 0);
});
test('untrusted data validation rejects sample-as-real, bad counts and duplicate dates', () => {
  const data = sampleData('test');
  assert.throws(() => validateData(data, 'test'));
  data.sample = false; data.source = 'github-graphql';
  assert.equal(validateData(data, 'test'), data);
  data.days.push(data.days[0]);
  assert.throws(() => validateData(data, 'test'));
  data.days.pop(); data.stats.commits = -1;
  assert.throws(() => validateData(data, 'test'));
  data.stats.commits = 1; data.days[0].date = '2026-02-31';
  assert.throws(() => validateData(data, 'test'));
});
test('fetch handles absent tokens, repository pagination and failed fetches without replacing saved data', async () => {
  await mkdir(path.join(root, 'profile/data'), { recursive: true });
  const sandbox = await mkdtemp(path.join(root, 'profile/data/fetch-test-'));
  const profile = path.join(sandbox, 'profile');
  await mkdir(profile);
  for (const file of ['fetch.mjs', 'data.mjs']) await copyFile(path.join(root, 'profile', file), path.join(profile, file));
  await writeFile(path.join(profile, 'config.json'), JSON.stringify({ username: 'test' }));
  const env = { ...process.env }; delete env.GITHUB_TOKEN;
  let result = spawnSync(process.execPath, [path.join(profile, 'fetch.mjs')], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /GITHUB_TOKEN is not set/);
  const destination = path.join(profile, 'data/github.json');
  await assert.rejects(access(destination));
  const mock = path.join(sandbox, 'mock.mjs');
  await writeFile(mock, `
    import assert from 'node:assert/strict';
    const repository = (name, isFork, stars, bytes) => ({name, isFork, stargazerCount: stars, languages: {edges: [{size: bytes, node: {name: 'JavaScript', color: '#f1e05a'}}], pageInfo: {hasNextPage: false}}});
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://api.github.com/graphql');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      if (process.env.MOCK_FAILURE) return {ok: false, status: 503};
      const {variables} = JSON.parse(options.body);
      const user = calls++ === 0 ? {login: 'test', followers: {totalCount: 2}, contributionsCollection: {startedAt: '2026-01-01', endedAt: '2026-01-02', totalCommitContributions: 3, totalIssueContributions: 1, totalPullRequestContributions: 2, contributionCalendar: {totalContributions: 6, weeks: [{contributionDays: [{date: '2026-01-01', contributionCount: 6}]}]}}} : {repositories: variables.cursor === null ? {nodes: [repository('a', false, 4, 100)], pageInfo: {hasNextPage: true, endCursor: 'next'}} : {nodes: [repository('b', true, 2, 999)], pageInfo: {hasNextPage: false, endCursor: null}}};
      return {ok: true, json: async () => ({data: {user}})};
    };
  `);
  const args = ['--import', pathToFileURL(mock).href, path.join(profile, 'fetch.mjs')];
  result = spawnSync(process.execPath, args, { env: { ...env, GITHUB_TOKEN: 'test-token' }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const saved = await readFile(destination, 'utf8');
  const data = JSON.parse(saved);
  assert.equal(data.stats.repos, 2); assert.equal(data.stats.stars, 6);
  assert.equal(data.languages[0].bytes, 100); assert.equal(data.sample, false);
  result = spawnSync(process.execPath, args, { env: { ...env, GITHUB_TOKEN: 'test-token', MOCK_FAILURE: '1' }, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.equal(await readFile(destination, 'utf8'), saved);
});
test('all 28 SVGs are well-formed, self-contained, accessible and rasterizable', async () => {
  const directory = path.join(root, 'profile/cards');
  const files = (await readdir(directory)).filter(f => f.endsWith('.svg'));
  assert.equal(files.length, 28);
  for (const filename of files) {
    const svg = await readFile(path.join(directory, filename), 'utf8');
    const errors = [];
    const document = new DOMParser({ onError: (level, message) => errors.push(`${level}: ${message}`) }).parseFromString(svg, 'image/svg+xml');
    assert.deepEqual(errors, [], filename);
    assert.equal(document.documentElement.tagName, 'svg');
    assert.ok(document.getElementsByTagName('title').length >= 1);
    assert.ok(document.getElementsByTagName('desc').length >= 1);
    assert.match(svg, /data:font\/woff2;base64,/);
    assert.match(svg, /prefers-reduced-motion:reduce/);
    assert.doesNotMatch(svg.replaceAll('http://www.w3.org/2000/svg', ''), /<script\b|<foreignObject\b|:hover|\bon\w+=|https?:\/\//i, `${filename}: no active/external content`);
    const dimensions = await sharp(Buffer.from(svg)).metadata();
    assert.ok(dimensions.width > 0 && dimensions.height > 0);
    await sharp(Buffer.from(svg)).resize({ width: 640 }).png().toBuffer();
    const embeddedFont = Buffer.from(svg.match(/base64,([A-Za-z0-9+/=]+)/)[1], 'base64');
    assert.equal(embeddedFont.subarray(0, 4).toString(), 'wOF2');
    assert.ok(embeddedFont.length < 50_000, 'font is subset, not the full font');
  }
});
test('README selects both themes and links every project and social card separately', async () => {
  const readme = await readFile(path.join(root, 'README.md'), 'utf8');
  assert.equal((readme.match(/<picture>/g) || []).length, 14);
  assert.equal((readme.match(/prefers-color-scheme: dark/g) || []).length, 14);
  assert.equal((readme.match(/<a href=/g) || []).length, 6);
  assert.equal((readme.match(/width="49%"/g) || []).length, 8);
  assert.doesNotMatch(readme, /Instagram|LinkedIn|width="23%"/);
  assert.equal((readme.match(/<img [^>]*alt="[^"]+"/g) || []).length, 14);
  for (const [picture] of readme.matchAll(/<picture>[\s\S]*?<\/picture>/g)) {
    assert.ok(!picture.includes('\n'), 'pictures must remain single-line inline HTML for GitHub Markdown');
  }
  const rows = readme.split(/\r?\n/).filter(line => line.startsWith('<p>'));
  assert.equal(rows.length, 4, 'stats, two project pairs and social links have explicit rows');
  for (const row of rows) {
    assert.equal((row.match(/<picture>/g) || []).length, 2);
    assert.ok(row.endsWith('</p>'));
  }
  for (const anchor of readme.matchAll(/<a href="[^"]+">(<picture>[^\n]+?<\/picture>)<\/a>/g)) {
    assert.match(anchor[1], /<source [^>]+><img /, 'dark source and fallback stay within the linked picture');
  }
  assert.equal([...readme.matchAll(/<a href="[^"]+"><picture>[^\n]+?<\/picture><\/a>/g)].length, 6);
  const config = JSON.parse(await readFile(path.join(root, 'profile/config.json'), 'utf8'));
  assert.deepEqual(config.links.map(link => link.name), ['GitHub', 'Email']);
});
