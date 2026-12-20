import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';
import { allocatePercent, sampleData, streaks, validateData } from './data.mjs';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const config = JSON.parse(await readFile(path.join(root, 'profile/config.json'), 'utf8'));
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const text = (x, y, value, size = 18, className = '', extra = '') => `<text x="${x}" y="${y}" font-size="${size}" class="${className}" ${extra}>${escape(value)}</text>`;
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 7);
const rounded = (x, y, w, h, fill, r = 3, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const random = index => ((index * 1664525 + 1013904223) >>> 0) % 5;
const duration = config.animationSeconds;
if (!/^[A-Za-z0-9-]{1,39}$/.test(config.username) || typeof config.name !== 'string' || config.name.length < 1 || config.name.length > 8 || !/^[A-Za-z0-9 ]+$/.test(config.name)) throw new Error('Use a GitHub username and a pixel name of 1–8 ASCII letters/digits');
if (!(duration >= 10 && duration <= 14) || config.stack.length > 16 || config.projects.length !== 4 || config.links.length !== 2) throw new Error('Expected a 10–14 second loop, at most 16 stack tiles, four projects and two links');
for (const theme of Object.values(config.themes)) {
  if (theme.squares?.length !== 5 || [theme.card, theme.border, theme.text, theme.secondary, ...theme.squares].some(c => !/^#[\da-f]{6}$/i.test(c))) throw new Error('Theme colors must be six-digit hex colors with five square levels');
}
for (const item of [...config.projects, ...config.links]) {
  if (item.url && !/^(https:\/\/|mailto:)/.test(item.url)) throw new Error('Project/social URLs must use HTTPS or mailto');
}
function localFile(relative) {
  const result = path.resolve(root, relative);
  if (!result.startsWith(root + path.sep)) throw new Error('Asset path must stay inside the repository');
  return result;
}

let data;
try { data = validateData(JSON.parse(await readFile(path.join(root, 'profile/data/github.json'), 'utf8')), config.username); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  data = sampleData(config.username);
  console.log('No token-fetched GitHub data: statistics, language and streak cards are labelled SAMPLE.');
}
const fontPath = path.join(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2');
const font = await readFile(fontPath);
const fontCache = new Map();
function wrap(value, columns, maximum = 3) {
  const lines = [];
  let line = '';
  for (const word of String(value).split(/\s+/)) {
    if ((line + ' ' + word).trim().length > columns && line) { lines.push(line); line = ''; }
    if (word.length > columns) {
      if (line) { lines.push(line); line = ''; }
      for (let offset = 0; offset < word.length; offset += columns) lines.push(word.slice(offset, offset + columns));
    } else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  if (lines.length > maximum) return [...lines.slice(0, maximum - 1), lines[maximum - 1].slice(0, columns - 1) + '…'];
  return lines;
}
function logo(slug, x, y, size, color) {
  const icon = Object.values(icons).find(value => value?.slug === slug && value?.path);
  if (icon) return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" d="${icon.path}"/></svg>`;
  const fallback = slug === 'mail'
    ? '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>'
    : '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m10 8-4 4 4 4m4-8 4 4-4 4"/>';
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${fallback}</g></svg>`;
}
function square(x, y, level, theme, index = 0, size = 12, className = 'build', extra = '') {
  return rounded(x, y, size, size, theme.squares[level], Math.min(2, size / 4), `class="${className}" style="--delay:${(index % 48 * 0.018).toFixed(3)}s" ${extra}`);
}
function heading(value, theme, subtitle = '', width = 1280) {
  return square(32, 30, 3, theme, 0, 12) + text(56, 43, value, 18, 'title') + (subtitle ? text(width - 30, 42, subtitle, 11, 'muted', 'text-anchor="end"') : '');
}
const sample = data.sample ? 'SAMPLE · illustrative, not account statistics' : `PUBLIC · ${data.period.from.slice(0, 10)} / ${data.period.to.slice(0, 10)}`;
async function card(name, width, height, themeName, body, title) {
  const theme = config.themes[themeName];
  const strings = [...body.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m => m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
  const characters = [...new Set(strings.join(''))].sort().join('');
  if (!fontCache.has(characters)) fontCache.set(characters, (await subsetFont(font, characters, { targetFormat: 'woff2' })).toString('base64'));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
<title id="title">${escape(title)}</title><desc id="desc">${escape(title)}. Animated square-grid illustration; reduced motion shows the finished state.</desc>
<style>
@font-face{font-family:JetBrainsMono;src:url(data:font/woff2;base64,${fontCache.get(characters)}) format('woff2');font-weight:400;font-style:normal}
text{font-family:JetBrainsMono,monospace;fill:${theme.text}}.muted{fill:${theme.secondary}}.accent{fill:${theme.squares[3]}}.title{letter-spacing:1.4px}
.build{opacity:1;transform-box:fill-box;transform-origin:center;animation:build ${duration}s ease-in-out infinite;animation-delay:calc(var(--delay,0s) - ${duration * .45}s)}
.reveal{opacity:1;animation:reveal ${duration}s ease-in-out infinite;animation-delay:calc(var(--delay,0s) - ${duration * .45}s)}
.flip{opacity:1;transform-box:fill-box;transform-origin:center;animation:flip ${duration}s ease-in-out infinite;animation-delay:calc(var(--delay,0s) - ${duration * .45}s)}
.noise{opacity:0;animation:noise ${duration}s ease-in-out infinite;animation-delay:-${duration * .45}s}.sweep{opacity:0;animation:sweep ${duration}s linear infinite;animation-delay:-${duration * .45}s}
@keyframes build{0%,3%{opacity:0;transform:scale(.2)}18%,85%{opacity:1;transform:scale(1)}96%,100%{opacity:0;transform:scale(.2)}}
@keyframes reveal{0%,8%{opacity:0}23%,89%{opacity:1}98%,100%{opacity:0}}
@keyframes flip{0%,3%{opacity:0;transform:scaleX(.05)}16%,87%{opacity:1;transform:scaleX(1)}98%,100%{opacity:0;transform:scaleX(.05)}}
@keyframes noise{0%,6%{opacity:.8}18%,100%{opacity:0}}
@keyframes sweep{0%,18%{opacity:0;transform:translateX(0)}23%{opacity:.7}39%{opacity:0;transform:translateX(650px)}100%{opacity:0;transform:translateX(650px)}}
@media(prefers-reduced-motion:reduce){.build,.reveal,.flip,.noise,.sweep{animation:none!important}.build,.reveal,.flip{opacity:1;transform:none}.noise,.sweep{opacity:0}}
</style>
${rounded(1, 1, width - 2, height - 2, theme.card, 14, `stroke="${theme.border}"`)}
${body}
</svg>\n`;
  await writeFile(path.join(root, 'profile/cards', `${name}-${themeName}.svg`), svg);
}

const alphabet = {
 A: ['01110','10001','10001','11111','10001','10001','10001'], B:['11110','10001','10001','11110','10001','10001','11110'], C:['01111','10000','10000','10000','10000','10000','01111'], D:['11110','10001','10001','10001','10001','10001','11110'], E:['11111','10000','10000','11110','10000','10000','11111'], F:['11111','10000','10000','11110','10000','10000','10000'], G:['01111','10000','10000','10111','10001','10001','01111'], H:['10001','10001','10001','11111','10001','10001','10001'], I:['11111','00100','00100','00100','00100','00100','11111'], J:['00111','00010','00010','00010','00010','10010','01100'], K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'], M:['10001','11011','10101','10101','10001','10001','10001'], N:['10001','11001','10101','10011','10001','10001','10001'], O:['01110','10001','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'], Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'], S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'], U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'], W:['10001','10001','10001','10101','10101','10101','01010'], X:['10001','10001','01010','00100','01010','10001','10001'], Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'], ' ':Array(7).fill('00000'),
 '0':['01110','10001','10011','10101','11001','10001','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],'4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],
};

const avatar = await sharp(localFile(config.photo.path)).rotate().extract(config.photo.crop).resize(40, 40, { fit: 'cover', kernel: 'lanczos3' }).removeAlpha().raw().toBuffer();
const background = config.photo.background.slice(1).match(/../g).map(c => parseInt(c, 16));
await mkdir(path.join(root, 'profile/cards'), { recursive: true });
const about = config.about.map((entry, index) => ({ ...entry, index })).sort((a, b) => (b.date || '0000').localeCompare(a.date || '0000') || a.index - b.index);

for (const themeName of ['light', 'dark']) {
  const theme = config.themes[themeName];
  let body = text(400, 54, '$ whoami', 14, 'muted');
  body += '<defs><clipPath id="avatar"><rect x="40" y="48" width="318" height="318" rx="7"/></clipPath></defs><g clip-path="url(#avatar)">';
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const offset = (y * 40 + x) * 3, rgb = [...avatar.subarray(offset, offset + 3)];
    const distance = Math.hypot(...rgb.map((v, i) => v - background[i]));
    const luminance = (rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722) / 255;
    // Dark ink on light paper; reverse the luminance mapping on dark paper.
    const level = distance <= config.photo.backgroundTolerance ? 0 : 1 + Math.min(3, Math.floor((themeName === 'light' ? 1 - luminance : luminance) * 4));
    body += square(40 + x * 8, 48 + y * 8, level, theme, x + y, 6.5);
  }
  body += '</g>';
  const name = config.name.toUpperCase(), pitch = Math.min(25, Math.floor(790 / (name.length * 6 - 1)));
  for (let letter = 0; letter < name.length; letter++) for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
    const index = letter * 6 + col, x = 400 + index * pitch, y = 90 + row * pitch;
    body += square(x, y, random(index + row * 71), theme, 0, pitch - 4, 'noise');
    if (alphabet[name[letter]][row][col] === '1') body += square(x, y, 3 + (row > 4 ? 1 : 0), theme, index * 2, pitch - 4);
  }
  body += rounded(400, 86, 3, pitch * 7, theme.squares[4], 1, 'class="sweep"');
  body += text(400, 316, config.role, 18, 'reveal');
  if (config.location) body += text(400, 348, config.location, 15, 'muted reveal');
  body += text(400, 382, `@${config.username}  /  build · learn · repeat`, 13, 'muted');
  await card('header', 1280, 420, themeName, body, `${config.name} — ${config.role}`);

  body = heading('ABOUT / git log', theme, 'public milestones + editorial notes');
  body += `<path d="M51 88V${88 + (about.length - 1) * 66}" stroke="${theme.border}" stroke-width="2" class="reveal"/>`;
  about.forEach((entry, index) => {
    const y = 94 + index * 66;
    body += square(45, y - 10, index ? 2 : 3, theme, index * 6, 12);
    body += text(78, y, hash(`${entry.message}|${entry.date}`), 13, 'accent reveal', `style="--delay:${index * .12}s"`);
    body += text(172, y, entry.message, 16, 'reveal');
    body += text(172, y + 23, entry.date || entry.dateLabel || 'undated', 11, 'muted');
    if (!index) body += text(1216, y, 'HEAD', 12, 'accent', 'text-anchor="end"');
  });
  await card('about', 1280, 104 + about.length * 66, themeName, body, 'About HEXA: git-log style milestones; hashes identify the displayed text, not real commits');

  const rows = Math.max(1, Math.ceil(config.stack.length / 8));
  body = heading('STACK / tools in the working tree', theme, `${config.stack.length} tools`);
  config.stack.forEach((tool, index) => {
    const x = 32 + index % 8 * 153, y = 74 + Math.floor(index / 8) * 126;
    body += `<g class="flip" style="--delay:${index * .09}s">${rounded(x, y, 143, 112, theme.squares[0], 7, `stroke="${theme.border}"`)}${logo(tool.icon, x + 53, y + 19, 36, theme.squares[3])}${text(x + 71.5, y + 85, tool.name, 13, '', 'text-anchor="middle"')}</g>`;
  });
  await card('stack', 1280, 94 + rows * 126, themeName, body, 'Technology stack');

  body = heading('ACTIVITY / log towers', theme, '', 630) + text(32, 72, sample, 10, 'muted');
  const measures = [['commits', 'COMMITS'], ['prs', 'PULL REQS'], ['issues', 'ISSUES'], ['stars', 'STARS'], ['repos', 'REPOS']];
  const maximum = Math.max(1, ...measures.map(([key]) => data.stats[key]));
  measures.forEach(([key, label], index) => {
    const levels = data.stats[key] ? Math.max(1, Math.round(Math.log1p(data.stats[key]) / Math.log1p(maximum) * 14)) : 0;
    const x = 38 + index * 116, top = 281 - levels * 11;
    body += text(x + 28, Math.max(101, top - 8), data.stats[key].toLocaleString('en-US'), 16, 'accent', 'text-anchor="middle"');
    for (let row = 0; row < levels; row++) for (let column = 0; column < 5; column++) body += square(x + column * 11, 270 - row * 11, Math.min(4, 1 + Math.floor(row / 4)), theme, row + index * 7, 8);
    body += text(x + 28, 305, label, 10, 'muted', 'text-anchor="middle"');
  });
  body += text(32, 334, `Followers ${data.stats.followers.toLocaleString('en-US')} · towers use log scale`, 10, 'muted');
  await card('stats', 630, 360, themeName, body, `GitHub public activity statistics${data.sample ? ' — SAMPLE data' : ''}`);

  body = heading('LANGUAGES / 100 squares', theme, '', 630) + text(32, 72, sample, 10, 'muted');
  const languages = allocatePercent(data.languages);
  let cell = 0;
  languages.forEach((language, index) => {
    const level = Math.min(4, index % 4 + 1), shape = index < 4 ? '' : `stroke="${theme.secondary}" stroke-width="1"`;
    for (let i = 0; i < language.percent; i++, cell++) body += square(32 + cell % 10 * 22, 92 + Math.floor(cell / 10) * 22, level, theme, cell % 10 + Math.floor(cell / 10), 17, 'build', shape);
    body += square(280, 100 + index * 34, level, theme, index, 12, '', shape);
    body += text(303, 111 + index * 34, language.name, 12);
    body += text(594, 111 + index * 34, `${language.percent}%`, 12, 'accent', 'text-anchor="end"');
  });
  if (!languages.length) body += text(32, 150, 'No public language bytes available.', 13, 'muted');
  body += text(32, 334, '1 square = 1% · repository bytes, not skill level', 10, 'muted');
  await card('languages', 630, 360, themeName, body, `Repository language byte shares${data.sample ? ' — SAMPLE data' : ''}`);

  body = heading('STREAK / the contribution year', theme, sample);
  const activity = streaks(data.days), ordered = data.days.toSorted((a, b) => a.date.localeCompare(b.date));
  const firstDay = new Date(`${ordered[0].date}T00:00:00Z`).getUTCDay();
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  ordered.forEach((day, index) => {
    const position = firstDay + index, column = Math.floor(position / 7), row = position % 7;
    const highlight = activity.longest.length && day.date >= activity.longest.from && day.date <= activity.longest.to;
    const level = Math.max(0, levels.indexOf(day.contributionLevel));
    body += `<g><title>${escape(`${day.date}: ${day.contributionCount} public contributions${highlight ? ' · longest streak' : ''}`)}</title>${square(42 + column * 22, 89 + row * 22, level, theme, column + row, 16, 'build', highlight ? `stroke="${theme.text}" stroke-width="1.2"` : '')}</g>`;
  });
  // Month/year range is explicit; no claim that this is a lifetime contribution count.
  body += text(42, 270, `${ordered[0].date} — ${ordered.at(-1).date}`, 12, 'muted');
  body += text(42, 307, `${activity.total.toLocaleString('en-US')} contributions`, 18, 'accent');
  body += text(400, 307, `Current ${activity.current} days`, 18);
  body += text(776, 307, `Longest ${activity.longest.length} days`, 18);
  body += text(776, 334, activity.longest.length ? `${activity.longest.from} / ${activity.longest.to}` : 'No active days in this period', 11, 'muted');
  body += text(42, 334, 'Outlined squares = longest streak · current allows an unfinished today', 10, 'muted');
  await card('streak', 1280, 362, themeName, body, `Public contribution calendar and streaks${data.sample ? ' — SAMPLE data' : ''}`);

  await card('projects', 1280, 88, themeName, heading('PROJECTS / selected repositories', theme, 'open a card to view its repository'), 'Selected projects');
  for (let index = 0; index < config.projects.length; index++) {
    const project = config.projects[index];
    body = square(32, 30, 3, theme, index, 12);
    wrap(project.name, 35, 2).forEach((line, i) => { body += text(56, 43 + i * 24, line, 17); });
    wrap(project.description, 49, 3).forEach((line, i) => { body += text(32, 113 + i * 23, line, 15, 'muted reveal'); });
    body += square(32, 195, 3, theme, 0, 8) + text(49, 204, project.language, 12, 'muted');
    let tagX = 32;
    for (const tag of project.tags.slice(0, 3)) {
      const tagWidth = tag.length * 7 + 20;
      body += rounded(tagX, 228, tagWidth, 26, theme.squares[0], 4) + text(tagX + 10, 245, tag, 11);
      tagX += tagWidth + 8;
    }
    for (let i = 0; i < 9; i++) body += square(461 + i % 5 * 22, 192 + Math.floor(i / 5) * 22, random(i + index), theme, i, 14);
    await card(`project-${index + 1}`, 630, 280, themeName, body, `${project.name}: ${project.description}`);
  }
  for (let index = 0; index < config.links.length; index++) {
    const link = config.links[index];
    body = logo(link.icon, 27, 32, 28, theme.squares[3]) + text(69, 53, link.name, 16);
    body += text(27, 88, link.url ? 'open connection ↗' : 'not configured', 11, 'muted');
    for (let i = 0; i < 5; i++) body += square(27 + i * 13, 109, link.url ? Math.min(i, 4) : 0, theme, i, 8);
    await card(`link-${index + 1}`, 300, 144, themeName, body, `${link.name}${link.url ? ' profile link' : ' — not configured'}`);
  }
  body = text(32, 45, '$ git push origin main', 15, 'muted');
  for (let i = 0; i < 48; i++) body += square(32 + i * 25, 67, 1 + i % 4, theme, i, 16);
  body += text(32, 125, 'Everything up-to-date.', 16, 'reveal');
  body += text(1244, 125, 'keep building.', 12, 'muted', 'text-anchor="end"');
  await card('footer', 1280, 154, themeName, body, 'Git push: Everything up-to-date');
}

// Keep inline HTML on one line: CommonMark can otherwise close an anchor's
// paragraph before its picture's source/img, breaking theme selection on GitHub.
const picture = (name, alt, width = '100%') => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" alt="${escape(alt)}" width="${width}"></picture>`;
const linked = (url, name, alt, width) => `<a href="${escape(url)}">${picture(name, alt, width)}</a>`;
const row = cards => `<p>${cards.join(' ')}</p>`;
const readme = [
  '<!-- Generated by profile/render.mjs. Edit profile/config.json, then run npm run render. -->',
  picture('header', `${config.name} — ${config.role}`), picture('about', 'About: milestones in a git log'), picture('stack', 'Technology stack'),
  row([picture('stats', `Public GitHub activity${data.sample ? ' — SAMPLE, illustrative numbers' : ''}`, '49%'), picture('languages', `Language byte shares${data.sample ? ' — SAMPLE' : ''}`, '49%')]),
  picture('streak', `Public contribution year and longest streak${data.sample ? ' — SAMPLE' : ''}`), picture('projects', 'Selected project repositories'),
  ...[0, 2].map(index => row(config.projects.slice(index, index + 2).map((p, offset) => linked(p.url, `project-${index + offset + 1}`, `${p.name}: ${p.description}`, '49%')))),
  '<a id="profile-links"></a>',
  row(config.links.map((link, i) => linked(link.url || '#profile-links', `link-${i + 1}`, `${link.name}${link.url ? '' : ' — URL not configured'}`, '49%'))),
  picture('footer', 'Everything up-to-date. Keep building.'),
  data.sample ? '> **SAMPLE DATA:** Activity, language and streak cards contain illustrative numbers, not this account’s statistics. The scheduled workflow replaces them with public GitHub data.' : `> Public GitHub data fetched ${data.fetchedAt.slice(0, 10)}. Contribution figures cover ${data.period.from.slice(0, 10)}–${data.period.to.slice(0, 10)}; stars, repositories and followers are current totals.`,
  '<details>\n<summary>How these cards work</summary>\n\nEdit [`profile/config.json`](profile/config.json). Run `npm ci`, `npm run fetch`, `npm run render`, and `npm test`. Fetch requires `GITHUB_TOKEN`; without it, existing data is retained or clearly labelled sample data is rendered. Languages count bytes in owned non-fork public repositories. Blank social URLs are visibly unconfigured and link back to this section. SVGs embed their subset font and contain no scripts, remote assets or hover interactions. See [`profile/SETUP.md`](profile/SETUP.md) for preview and automation details.\n\n</details>',
].join('\n\n') + '\n';
await writeFile(path.join(root, 'README.md'), readme);
console.log(`Rendered 28 self-contained SVGs and README.md (${data.sample ? 'SAMPLE' : 'GitHub public'} data).`);
