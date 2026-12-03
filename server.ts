/** CycloSense API and static server (report section 20). Uses only Node built-ins. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCycloneEvent, getInitialDemoEvents } from './src/ml/engine';
import { buildAdvisory } from './src/server/advisory';
import { createZip } from './src/server/zip';
import type { CycloneEvent, SimulationParams } from './src/types';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = existsSync(join(here, 'package.json')) ? here : resolve(here, '..');
const PUBLIC = join(ROOT, 'dist', 'public');
const BODY_LIMIT = 10 * 1024 * 1024;

function loadEnv() {
  const file = join(ROOT, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  // Requiring JSON stops other websites from posting to this local server with a plain form.
  if (!String(req.headers['content-type']).startsWith('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413, 'Request body exceeds 10 MB');
    chunks.push(chunk);
  }
  let value: unknown;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new HttpError(400, 'Invalid JSON'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Body must be a JSON object');
  return value as Record<string, unknown>;
}

function num(body: Record<string, unknown>, key: string, min: number, max: number, integer = false): number | undefined {
  const v = body[key];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
    throw new HttpError(400, `"${key}" must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}`);
  }
  return v;
}

export function parseParams(body: Record<string, unknown>): SimulationParams {
  const stage = num(body, 'stage', 0, 5, true);
  if (stage === undefined) throw new HttpError(400, '"stage" is required (0-5)');
  return {
    stage,
    seed: num(body, 'seed', 0, 4294967295, true) ?? 42,
    name: typeof body.name === 'string' ? body.name.slice(0, 40) : undefined,
    lat: num(body, 'lat', 0, 30),
    lon: num(body, 'lon', 60, 100),
    heading: num(body, 'heading', 0, 360),
    speed_kmh: num(body, 'speed_kmh', 0, 60),
    forceEye: body.forceEye === true,
    sst_c: num(body, 'sst_c', 20, 35),
    shear_kt: num(body, 'shear_kt', 0, 60),
  };
}

const summary = ({ matrices, features, thumbnails, ...rest }: CycloneEvent) => rest;

function sourceFiles(dir = ''): { name: string; data: Buffer }[] {
  const TOP = ['src', 'scripts', 'tests', 'dist', 'server.ts', 'index.html', 'package.json', 'tsconfig.json',
    'README.md', '.env.example', '.gitignore', 'start.bat', 'start.sh'];
  const names = dir ? readdirSync(join(ROOT, dir)) : TOP.filter((n) => existsSync(join(ROOT, n)));
  return names.flatMap((n) => {
    const rel = dir ? `${dir}/${n}` : n;
    return statSync(join(ROOT, rel)).isDirectory()
      ? sourceFiles(rel)
      : [{ name: rel, data: readFileSync(join(ROOT, rel)) }];
  });
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
};

function serveStatic(path: string, res: ServerResponse) {
  const file = resolve(PUBLIC, '.' + (path === '/' ? '/index.html' : path));
  if (!file.startsWith(PUBLIC + sep) || !existsSync(file) || !statSync(file).isFile()) {
    return send(res, 404, { error: 'Not found' });
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(readFileSync(file));
}

export function createApp() {
  const events = getInitialDemoEvents();
  const find = (id: string) => {
    const e = events.find((x) => x.id === id);
    if (!e) throw new HttpError(404, `Unknown event id "${id}"`);
    return e;
  };

  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      const route = `${req.method} ${path}`;
      let m: RegExpExecArray | null;

      if (route === 'GET /api/health') {
        return send(res, 200, { status: 'ok', service: 'cyclosense', simulated: true, ai: Boolean(process.env.GEMINI_API_KEY) });
      }
      if (route === 'GET /api/events') return send(res, 200, events.map(summary));
      if (req.method === 'GET' && (m = /^\/api\/events\/([^/]+)(\/forecast)?$/.exec(path))) {
        const e = find(m[1]);
        return send(res, 200, m[2] ? { id: e.id, simulated: true, forecast: e.forecast } : e);
      }
      if (route === 'POST /api/classify') {
        const e = generateCycloneEvent(parseParams(await readJson(req)));
        const { thumbnails, ...rest } = e;
        return send(res, 200, {
          true_stage: e.true_stage,
          classification: {
            stage: e.stage, stage_name: e.stage_name, confidence: e.confidence,
            probabilities: e.probabilities, features: e.features, t_number: e.t_number,
          },
          event: rest,
        });
      }
      if (route === 'POST /api/gemini/advisory') {
        // Only an id or simulation parameters are accepted; the facts are always rebuilt here.
        const body = await readJson(req);
        const e = typeof body.id === 'string' && events.some((x) => x.id === body.id)
          ? find(body.id)
          : body.params && typeof body.params === 'object'
            ? generateCycloneEvent(parseParams(body.params as Record<string, unknown>))
            : find(String(body.id));
        return send(res, 200, await buildAdvisory(e, process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || undefined));
      }
      if (route === 'GET /api/download-bundle') {
        const zip = createZip(sourceFiles().map((f) => ({ ...f, name: `cyclosense/${f.name}` })));
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="cyclosense.zip"',
          'Content-Length': zip.length,
        });
        return res.end(zip);
      }
      if (path.startsWith('/api/')) return send(res, 404, { error: 'Unknown API route' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
      return serveStatic(path, res);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'Internal server error' });
    }
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadEnv();
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  const server = createApp();
  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(err.code === 'EADDRINUSE'
      ? `Port ${port} is already in use. Set PORT to another number (for example PORT=3001) and try again.`
      : err.message);
    process.exit(1);
  });
  server.listen(port, host, () => console.log(`CycloSense (simulation) running at http://localhost:${port}`));
}
