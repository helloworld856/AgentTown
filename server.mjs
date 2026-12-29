import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { spawn } from 'node:child_process';
import { CodexFeed } from './lib/rollout.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/town.css', ['town.css', 'text/css; charset=utf-8']],
  ['/town.js', ['town.js', 'text/javascript; charset=utf-8']],
  ['/codex.js', ['codex.js', 'text/javascript; charset=utf-8']],
  ['/neighborhood.js', ['neighborhood.js', 'text/javascript; charset=utf-8']],
  ['/aliases.js', ['aliases.js', 'text/javascript; charset=utf-8']],
  ['/reminders.js', ['reminders.js', 'text/javascript; charset=utf-8']],
  ['/pencil.svg', ['pencil.svg', 'image/svg+xml']],
  ['/leaf.svg', ['leaf.svg', 'image/svg+xml']]
]);

export function townServer(feed) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const fail = code => res.writeHead(code).end();
    const port = req.socket.localPort;
    const host = req.headers.host;
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return fail(403);
    if (req.headers.origin && req.headers.origin !== 'http://' + host) return fail(403);
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    try {
      if (req.url === '/api/status') {
        if (req.headers['x-agent-town'] !== '1') return fail(403);
        const status = await feed.read();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(status));
      }
      const asset = assets.get(req.url);
      if (!asset) return fail(404);
      const content = await readFile(join(root, 'public', asset[0]));
      res.writeHead(200, { 'Content-Type': asset[1] });
      res.end(content);
    } catch {
      fail(500);
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    thread: { type: 'string' }, project: { type: 'string', multiple: true },
    port: { type: 'string' },
    open: { type: 'boolean' }
  } });
  const port = Number(values.port ?? 43177);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口应为 1 到 65535 之间的整数');
  const thread = values.thread;
  const projects = [...(values.project || []), ...positionals];
  if (thread && projects.length) throw new Error('请选择 --thread 或 --project 其中一种范围');
  const feed = new CodexFeed({
    projects,
    preferredThread: process.env.CODEX_THREAD_ID,
    home: process.env.CODEX_HOME || join(homedir(), '.codex'),
    thread
  });
  const launch = url => {
    const browser = spawn('explorer.exe', [url], { windowsHide: true, stdio: 'ignore' });
    browser.on('error', () => console.log('浏览器无法自动打开，请访问 ' + url));
    browser.unref();
  };
  const openBrowser = values.open && process.platform === 'win32';
  const server = townServer(feed);
  // An existing instance can be watching a different project. Never attach
  // a newly dropped folder to that unrelated session.
  let allowFallback = openBrowser && values.port === undefined;
  server.on('error', err => {
    if (allowFallback && err.code === 'EADDRINUSE') {
      allowFallback = false;
      server.listen(0, '127.0.0.1');
      return;
    }
    console.error(err.code === 'EADDRINUSE' ? '端口已占用，请打开已启动的青芽镇或换用 --port。' : '服务启动失败。');
    process.exitCode = 1;
  });
  server.once('listening', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    console.log('青芽镇  ' + url);
    console.log(thread ? '只读跟随指定的 Codex 对话。' :
      projects.length ? '只读跟随所选项目的 Codex 任务。' : '只读跟随本机所有项目的 Codex 主对话。');
    console.log('按 Ctrl+C 停止服务。');
    if (openBrowser) launch(url);
  });
  server.listen(port, '127.0.0.1');
}
