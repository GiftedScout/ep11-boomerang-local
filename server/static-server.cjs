'use strict';
// Zero-dependency local static server for the offline Ep11 game.
// Used both by tools/serve.cjs (browser dev) and electron/main.js.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function createStaticServer(options = {}) {
  const root = path.resolve(options.root || path.join(__dirname, '..', 'app'));
  const api = options.api || {};

  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      res.writeHead(400); res.end('bad request'); return;
    }

    // ---- local API stubs (the only endpoints the offline client may call) ----
    if (pathname === '/api/rank/play/bots') {
      return json(res, 200, { bots: [], total: 0 });
    }
    if (pathname === '/api/bench-summary') {
      return json(res, 200, api.benchSummary || {});
    }
    if (pathname === '/api/health') {
      return json(res, 200, { ok: true, offline: true });
    }
    if (pathname.startsWith('/api/')) {
      return json(res, 404, { error: 'offline' });
    }

    if (pathname === '/') pathname = '/index.html';
    // original site routes mapped onto the offline shell
    if (pathname === '/ep11/' || pathname === '/ep11/play.html' || pathname === '/play.html') pathname = '/index.html';

    const filePath = path.normalize(path.join(root, pathname));
    if (!filePath.startsWith(root + path.sep) && filePath !== root) {
      res.writeHead(403); res.end('forbidden'); return;
    }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 ' + pathname);
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const type = MIME[ext] || 'application/octet-stream';
      const headers = {
        'Content-Type': type,
        'Content-Length': st.size,
        // large immutable media can be cached in memory; code stays fresh in dev
        'Cache-Control': /\.(webp|wasm|bin)$/.test(ext) ? 'public, max-age=86400' : 'no-cache',
        'Accept-Ranges': 'bytes',
      };
      // minimal Range support (useful for media / debugging)
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m) {
          let start = m[1] === '' ? null : parseInt(m[1], 10);
          let end = m[2] === '' ? null : parseInt(m[2], 10);
          if (start === null && end !== null) { start = Math.max(0, st.size - end); end = st.size - 1; }
          if (start === null) start = 0;
          if (end === null || end >= st.size) end = st.size - 1;
          if (start <= end) {
            res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}` });
            fs.createReadStream(filePath, { start, end }).pipe(res);
            return;
          }
        }
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') { res.end(); return; }
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => { res.destroy(); });
      stream.pipe(res);
    });
  });

  return server;
}

function listen(server, port = 0, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ port: addr.port, url: `http://${host}:${addr.port}`, host });
    });
  });
}

module.exports = { createStaticServer, listen, MIME };

if (require.main === module) {
  (async () => {
    const port = Number(process.env.PORT || process.argv[2] || 31011);
    const host = process.env.HOST || '127.0.0.1';
    const server = createStaticServer();
    const info = await listen(server, port, host);
    console.log(`[ep11-local] serving ${path.join(__dirname, '..', 'app')}`);
    console.log(`[ep11-local] open ${info.url}/`);
  })();
}
