import http from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await readFile(path.join(root, 'profile/config.json'), 'utf8'));
const names = ['header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects', ...config.projects.map((_, i) => `project-${i + 1}`), ...config.links.map((_, i) => `link-${i + 1}`), 'footer'];
const image = (name, theme) => `<img src="/profile/cards/${name}-${theme}.svg" alt="${name} (${theme})" class="${['stats', 'languages'].includes(name) || name.startsWith('project-') || name.startsWith('link-') ? 'half' : ''}">`;
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>HEXA · GitHub profile preview</title><style>
*{box-sizing:border-box}body{margin:0;background:#eee;color:#222;font:15px system-ui,sans-serif}header{position:sticky;top:0;padding:16px 24px;background:#fff;border-bottom:1px solid #ccc;z-index:2}a{color:inherit}main{display:flex;gap:24px;align-items:start;padding:24px;overflow:auto}.profile{flex:0 0 894px;border:1px solid #ddd;border-radius:6px;padding:32px;background:#fff}.profile.dark{background:#0d1117;border-color:#30363d;color:#c9d1d9}h2{margin:0 0 24px}section img{display:inline-block;width:100%;vertical-align:top;margin:0 0 12px}.half{max-width:49%}.quarter{max-width:23%}p{line-height:1.5}.cards{font-size:0}.cards img:nth-child(even).half{margin-left:1%}.quarter{margin-right:1.2%}@media(max-width:960px){main{display:block}.profile{width:100%;margin-bottom:24px;padding:16px}.half{width:49%}.quarter{width:23%}}
</style><header><strong>GitHub-width preview</strong> · Both themes · Embedded SVG fonts · <a href="/">Refresh</a><br>Each panel is 894px wide (830px content). Reduce motion in your OS/browser to inspect the finished static state.</header><main>${['light', 'dark'].map(theme => `<section class="profile ${theme}"><h2>${theme === 'light' ? 'Light' : 'Dark'} · HEXA / README.md</h2><div class="cards">${names.map(name => image(name, theme)).join('\n')}</div><p>Statistics are labelled SAMPLE until a token-backed fetch succeeds. Blank social destinations remain visibly unconfigured.</p></section>`).join('')}</main></html>`;
const server = http.createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/') { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'" }); response.end(page); return; }
    // Serve generated images only, not configuration, .git, tokens or other files.
    if (!/^\/profile\/cards\/[a-z0-9-]+\.svg$/.test(pathname)) { response.writeHead(404); response.end('Not found'); return; }
    const filename = await realpath(path.join(root, pathname.slice(1)));
    if (!filename.startsWith(path.join(root, 'profile/cards') + path.sep)) throw new Error('Invalid asset path');
    const contents = await readFile(filename);
    response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; sandbox" });
    response.end(contents);
  } catch { response.writeHead(404); response.end('Not found'); }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => console.log(`Preview running at http://127.0.0.1:${port}`));
