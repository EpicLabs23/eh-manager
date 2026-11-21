import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import chalk from 'chalk';

// One-time host setup: what nginx shows for a hostname that points at this
// server but has no site on it (a domain not added to any account yet, a
// typo, the bare IP).
//
// Out of the box that is Ubuntu's sites-enabled/default ("Welcome to nginx!")
// on port 80, and on 443 whichever TLS server block nginx loaded first -
// another site's certificate and content (often the EHM panel's, since
// conf.d loads before sites-enabled).
//
// This writes two files:
//   conf.d/eh-default-server.conf      port 80: a neutral "no site here" page (404)
//   conf.d/eh-default-server-ssl.conf  port 443: ssl_reject_handshake (nginx 1.19.4+)
// and disables sites-enabled/default if it is the untouched package file.
// A default_server the admin set up anywhere else is left alone.

const NGINX_CONF = '/etc/nginx/nginx.conf';
const CONF_D = '/etc/nginx/conf.d';
const SITES_ENABLED = '/etc/nginx/sites-enabled';
const STOCK_LINK = `${SITES_ENABLED}/default`;
const STOCK_TARGET = '/etc/nginx/sites-available/default';
export const HTTP_CONF = `${CONF_D}/eh-default-server.conf`;
export const SSL_CONF = `${CONF_D}/eh-default-server-ssl.conf`;
const OWN_FILES = [HTTP_CONF, SSL_CONF];
const ALL_KEYS = ['v4:80', 'v6:80', 'v4:443', 'v6:443'];

const stripComments = (text) => text.replace(/#[^\n]*/g, '');
const normalize = (text) => stripComments(text).replace(/\s+/g, ' ').trim();

// Debian/Ubuntu package sites-available/default without its comments.
const STOCK_DEFAULT_NORMALIZED = normalize(`server {
  listen 80 default_server;
  listen [::]:80 default_server;
  root /var/www/html;
  index index.html index.htm index.nginx-debian.html;
  server_name _;
  location / {
    try_files $uri $uri/ =404;
  }
}`);

export const isStockDefault = (text) => normalize(text) === STOCK_DEFAULT_NORMALIZED;

// default_server (or old-style `default`) listens in a conf text, as "v4:80" etc.
export function defaultServerListens(text) {
  const found = new Set();
  for (const m of stripComments(text).matchAll(/(?:^|[\s;{}])listen\s+([^;]+);/g)) {
    const parts = m[1].trim().split(/\s+/);
    if (!parts.slice(1).some((p) => p === 'default_server' || p === 'default')) continue;
    const addr = parts[0];
    if (addr.startsWith('unix:')) continue;
    const v6 = addr.startsWith('[');
    const portMatch = v6 ? /\]:(\d+)$/.exec(addr) : /(?:^|:)(\d+)$/.exec(addr);
    found.add(`${v6 ? 'v6' : 'v4'}:${portMatch ? Number(portMatch[1]) : 80}`);
  }
  return found;
}

const listDir = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
const readOrNull = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return null; // missing, broken symlink, directory
  }
};

export function scanDefaultServers() {
  const claimedElsewhere = new Set();
  let stockDefaultPresent = false;
  const files = [
    ...listDir(CONF_D).filter((n) => n.endsWith('.conf')).map((n) => path.join(CONF_D, n)),
    ...listDir(SITES_ENABLED).map((n) => path.join(SITES_ENABLED, n)),
  ].filter((p) => !OWN_FILES.includes(p));
  for (const file of files) {
    const text = readOrNull(file);
    if (text === null) continue;
    if (file === STOCK_LINK && isStockDefault(text)) {
      stockDefaultPresent = true;
      continue;
    }
    for (const key of defaultServerListens(text)) claimedElsewhere.add(key);
  }
  return { claimedElsewhere, stockDefaultPresent };
}

// No `$` (nginx would expand it), `'` (string delimiter) or `\`.
export const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>No website here yet</title>
<style>
:root { color-scheme: light dark; --bg: #f6f7f9; --card: #fff; --fg: #1d2330; --muted: #5b6475; --line: #e2e5ea; }
@media (prefers-color-scheme: dark) { :root { --bg: #12151b; --card: #1a1e26; --fg: #e8eaef; --muted: #9aa3b2; --line: #2a303b; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px;
  background: var(--bg); color: var(--fg); font: 16px/1.55 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
main { max-width: 520px; width: 100%; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 32px 28px; }
h1 { font-size: 22px; line-height: 1.3; margin: 0 0 12px; }
p { margin: 0 0 12px; color: var(--muted); }
p:last-child { margin-bottom: 0; }
strong { color: var(--fg); font-weight: 600; }
</style>
</head>
<body>
<main>
<h1>No website here yet</h1>
<p>This domain points to this server, but no website has been set up for it.</p>
<p><strong>If this is your domain:</strong> add it to your hosting account in the control panel. Once it is added, this page is replaced by your site.</p>
<p><strong>Just visiting?</strong> The site may still be under construction. Please check back later.</p>
</main>
</body>
</html>
`;

export function renderHttp(ipv6, keys) {
  const listens = [];
  if (keys.has('v4:80')) listens.push('listen 80 default_server;');
  if (ipv6 && keys.has('v6:80')) listens.push('listen [::]:80 default_server;');
  if (listens.length === 0) return null;
  return `# Catch-all for hostnames with no site on this server - written by \`eh-manager nginx-default-page\`.
# Undo with \`eh-manager nginx-default-page --undo\`.
server {
    ${listens.join('\n    ')}
    server_name _;

    location = /robots.txt {
        default_type text/plain;
        return 200 "User-agent: *\\nDisallow: /\\n";
    }

    location / {
        default_type text/html;
        add_header Cache-Control "no-store" always;
        return 404 '${PAGE_HTML}';
    }
}
`;
}

export function renderSsl(ipv6, keys) {
  const listens = [];
  if (keys.has('v4:443')) listens.push('listen 443 ssl default_server;');
  if (ipv6 && keys.has('v6:443')) listens.push('listen [::]:443 ssl default_server;');
  if (listens.length === 0) return null;
  return `# Catch-all for HTTPS hostnames with no site on this server - written by \`eh-manager nginx-default-page\`.
# Without it nginx answers an unknown name with the first TLS server block it
# loaded (another site's certificate and content). The handshake is refused instead.
server {
    ${listens.join('\n    ')}
    server_name _;
    ssl_reject_handshake on;
}
`;
}

// ssl_reject_handshake arrived in nginx 1.19.4 (Ubuntu 22.04 ships 1.18).
export function supportsRejectHandshake(versionOutput) {
  const m = /nginx\/(\d+)\.(\d+)\.(\d+)/.exec(versionOutput);
  if (!m) return false;
  const [maj, min, patch] = m.slice(1).map(Number);
  if (maj !== 1) return maj > 1;
  if (min !== 19) return min > 19;
  return patch >= 4;
}

function run(cmd, args) {
  try {
    const out = execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, output: out };
  } catch (err) {
    return { ok: false, output: `${err.stdout ?? ''}${err.stderr ?? ''}` || err.message };
  }
}

// nginx -v / -t write to stderr; execFileSync only returns stdout on success.
function nginxOutput(args) {
  try {
    return execFileSync('nginx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) || '';
  } catch (err) {
    return `${err.stdout ?? ''}${err.stderr ?? ''}`;
  }
}

function nginxTest() {
  const r = run('sh', ['-c', 'nginx -t 2>&1']);
  return { ok: r.ok && /test is successful/.test(r.output), output: r.output };
}

function reload() {
  const r = run('systemctl', ['reload', 'nginx']);
  if (!r.ok) {
    const s = run('service', ['nginx', 'reload']);
    if (!s.ok) throw new Error(`nginx reload failed: ${s.output}`);
  }
}

function snapshot(p) {
  let st;
  try {
    st = fs.lstatSync(p);
  } catch {
    return { p, existed: false };
  }
  return st.isSymbolicLink()
    ? { p, existed: true, link: fs.readlinkSync(p) }
    : { p, existed: true, content: fs.readFileSync(p, 'utf8') };
}

function restore(snaps) {
  for (const s of snaps) {
    try {
      fs.rmSync(s.p, { force: true });
    } catch {
      /* ignore */
    }
    if (!s.existed) continue;
    if (s.link !== undefined) fs.symlinkSync(s.link, s.p);
    else fs.writeFileSync(s.p, s.content);
  }
}

// Writes/removes files, tests, and rolls back on failure. Returns true if applied.
function applyChanges(changes, label) {
  const snaps = changes.map((c) => snapshot(c.path));
  for (const c of changes) {
    if (c.content === null) fs.rmSync(c.path, { force: true });
    else if (c.symlinkTo) fs.symlinkSync(c.symlinkTo, c.path);
    else fs.writeFileSync(c.path, c.content, { mode: 0o644 });
  }
  const test = nginxTest();
  if (!test.ok) {
    restore(snaps);
    console.error(chalk.red(`nginx -t failed for ${label}; changes reverted, nginx not reloaded:`));
    console.error(test.output.trim());
    return false;
  }
  return true;
}

function preflight() {
  if (process.getuid && process.getuid() !== 0) throw new Error('Run as root (sudo su).');
  if (!fs.existsSync(NGINX_CONF)) throw new Error(`${NGINX_CONF} not found - is nginx installed?`);
  const conf = stripComments(fs.readFileSync(NGINX_CONF, 'utf8'));
  if (!/(^|[\s;{}])include\s+\/etc\/nginx\/conf\.d\/\*\.conf\s*;/.test(conf)) {
    throw new Error(`${NGINX_CONF} doesn't include /etc/nginx/conf.d/*.conf in its http block. Add it back, then re-run.`);
  }
  const before = nginxTest();
  if (!before.ok) throw new Error(`nginx -t already fails before any change; fix that first:\n${before.output.trim()}`);
}

export function installDefaultPage({ dryRun = false } = {}) {
  preflight();
  const { claimedElsewhere, stockDefaultPresent } = scanDefaultServers();
  const ipv6 = fs.existsSync('/proc/net/if_inet6');
  const wanted = new Set(ALL_KEYS.filter((k) => !claimedElsewhere.has(k) && (ipv6 || k.startsWith('v4'))));
  for (const port of [80, 443]) {
    if (claimedElsewhere.has(`v4:${port}`)) {
      console.log(chalk.yellow(`Port ${port} already has your own default_server; leaving it alone.`));
    }
  }

  const httpContent = renderHttp(ipv6, wanted);
  let sslContent = renderSsl(ipv6, wanted);
  if (sslContent && !supportsRejectHandshake(nginxOutput(['-v']))) {
    console.log(
      chalk.yellow('nginx is older than 1.19.4 (no ssl_reject_handshake): skipping the HTTPS part. Unknown HTTPS hostnames still get the first TLS site.'),
    );
    sslContent = null;
  }

  const httpChanges = [];
  if (httpContent !== null) {
    httpChanges.push({ path: HTTP_CONF, content: httpContent });
    if (stockDefaultPresent) httpChanges.push({ path: STOCK_LINK, content: null });
  } else if (fs.existsSync(HTTP_CONF)) {
    httpChanges.push({ path: HTTP_CONF, content: null });
  }
  const sslChanges = sslContent !== null
    ? [{ path: SSL_CONF, content: sslContent }]
    : fs.existsSync(SSL_CONF) ? [{ path: SSL_CONF, content: null }] : [];

  if (dryRun) {
    for (const c of [...httpChanges, ...sslChanges]) {
      console.log(chalk.cyan(c.content === null ? `Would remove ${c.path}` : `Would write ${c.path}`));
    }
    if (httpChanges.length + sslChanges.length === 0) console.log('Nothing to do.');
    return;
  }

  let changed = false;
  // Port 80, with the stock default removed in the same step: two
  // default_server blocks on one port fail `nginx -t`.
  if (httpChanges.length && applyChanges(httpChanges, 'port 80')) {
    changed = true;
    if (stockDefaultPresent) console.log(chalk.green(`Disabled ${STOCK_LINK} (${STOCK_TARGET} is kept).`));
    console.log(chalk.green(`${httpContent === null ? 'Removed' : 'Wrote'} ${HTTP_CONF}`));
  }
  // Port 443 on its own: if it fails, port 80 still gets its page.
  if (sslChanges.length && applyChanges(sslChanges, 'port 443')) {
    changed = true;
    console.log(chalk.green(`${sslContent === null ? 'Removed' : 'Wrote'} ${SSL_CONF}`));
  }
  if (changed) {
    reload();
    console.log(chalk.green('nginx reloaded.'));
  } else {
    console.log('Nothing changed.');
  }
}

export function undoDefaultPage({ dryRun = false } = {}) {
  preflight();
  const changes = OWN_FILES.filter((p) => fs.existsSync(p)).map((p) => ({ path: p, content: null }));
  let relink = false;
  try {
    fs.lstatSync(STOCK_LINK);
  } catch {
    relink = fs.existsSync(STOCK_TARGET);
  }
  if (relink) changes.push({ path: STOCK_LINK, symlinkTo: STOCK_TARGET });
  if (changes.length === 0) {
    console.log('Nothing to undo.');
    return;
  }
  if (dryRun) {
    for (const c of changes) console.log(chalk.cyan(c.symlinkTo ? `Would re-enable ${STOCK_LINK}` : `Would remove ${c.path}`));
    return;
  }
  if (!applyChanges(changes, 'undo')) process.exit(1);
  reload();
  for (const c of changes) console.log(chalk.green(c.symlinkTo ? `Re-enabled ${STOCK_LINK}` : `Removed ${c.path}`));
  console.log(chalk.green('nginx reloaded.'));
}
