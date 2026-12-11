import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { convert, PRESETS, ConvertError } from './vectorize.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.IMG2SVG_PORT || 8790);
const MAX_BODY = 40 * 1024 * 1024; // 40 MB

function reply(res, status, type, body, extra = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'X-Svg-Paths, X-Svg-Width, X-Svg-Height, X-Svg-Bytes, X-Svg-Engine',
    ...extra,
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ConvertError('Image is larger than 40 MB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    return reply(res, 204, 'text/plain', '', {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  }

  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return reply(res, 200, 'text/html; charset=utf-8', await readFile(path.join(__dirname, 'index.html')));
    }

    if (req.method === 'GET' && url.pathname === '/api/presets') {
      const list = Object.entries(PRESETS).map(([name, p]) => ({ name, colors: p.colors }));
      return reply(res, 200, 'application/json', JSON.stringify({ presets: list }));
    }

    if (req.method === 'GET' && url.pathname === '/api/health') {
      return reply(res, 200, 'application/json', JSON.stringify({ ok: true }));
    }

    if (req.method === 'POST' && url.pathname === '/api/convert') {
      const image = await readBody(req);
      const started = Date.now();
      const result = convert(image, {
        preset: url.searchParams.get('preset') || 'chart',
        colors: Number(url.searchParams.get('colors')) || undefined,
        maxEdge: Number(url.searchParams.get('maxEdge')) || undefined,
        transparent: ['1', 'true', 'yes'].includes((url.searchParams.get('transparent') || '').toLowerCase()),
        engine: url.searchParams.get('engine') === 'imagetracer' ? 'imagetracer' : 'vtracer',
        spacing: Number(url.searchParams.get('spacing')) || undefined,
      });
      const headers = {
        'X-Svg-Paths': String(result.paths),
        'X-Svg-Width': String(result.width),
        'X-Svg-Height': String(result.height),
        'X-Svg-Bytes': String(Buffer.byteLength(result.svg)),
        'X-Svg-Millis': String(Date.now() - started),
        'X-Svg-Engine': String(result.engine),
        'Cache-Control': 'no-store',
      };

      if (url.searchParams.get('format') === 'json') {
        return reply(res, 200, 'application/json', JSON.stringify({ ...result, millis: Date.now() - started }), headers);
      }
      return reply(res, 200, 'image/svg+xml; charset=utf-8', result.svg, headers);
    }

    return reply(res, 404, 'application/json', JSON.stringify({ error: 'Not found.' }));
  } catch (error) {
    const status = error instanceof ConvertError ? 400 : 500;
    return reply(res, status, 'application/json', JSON.stringify({ error: error.message }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`img2svg engine on http://localhost:${PORT}`);
});
