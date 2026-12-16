import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  getRequestOrigin,
  buildLinkHeader,
  wantsMarkdown,
  resolveRouteMeta,
  buildRobotsTxt,
  buildSitemapXml,
  buildLlmsTxt,
  buildMcpServerCard,
  buildMarkdownForRoute,
  injectHtmlMetadata,
  escapeHtml,
} from './serverAgentSupport.ts';

function loadEnvIfPresent() {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    if (typeof (process as any).loadEnvFile === 'function') {
      (process as any).loadEnvFile(envPath);
      return;
    }
    const raw = fs.readFileSync(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = val;
      }
    }
  } catch {
    // Optional .env file
  }
}

loadEnvIfPresent();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function getStoreFilePath(): string {
  const primaryPath = path.resolve(process.cwd(), 'data/store.json');
  if (fs.existsSync(primaryPath)) return primaryPath;
  const secondaryPath = path.resolve(__dirname, '../data/store.json');
  if (fs.existsSync(secondaryPath)) return secondaryPath;
  const tertiaryPath = path.resolve(__dirname, 'data/store.json');
  if (fs.existsSync(tertiaryPath)) return tertiaryPath;
  return primaryPath;
}

function readStoreData() {
  const filePath = getStoreFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(content);
    }
  } catch (err) {
    console.error('Error reading store data:', err);
  }
  return null;
}

function writeStoreData(data: any) {
  const filePath = getStoreFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const payload = {
    ...data,
    lastUpdated: new Date().toISOString(),
  };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return payload;
}

async function readJsonBody(req: http.IncomingMessage, maxBytes = 15 * 1024 * 1024): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendResponse(
  res: http.ServerResponse,
  status: number,
  headers: Record<string, string>,
  body?: string | Buffer
) {
  res.writeHead(status, headers);
  if (body !== undefined) {
    res.end(body);
  } else {
    res.end();
  }
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  data: unknown,
  extraHeaders: Record<string, string> = {}
) {
  sendResponse(
    res,
    status,
    {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
    JSON.stringify(data)
  );
}

async function generateTranslationWithFallback(
  apiKey: string,
  prompt: string,
  responseMimeType?: string
): Promise<string | null> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  for (const model of models) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const payload: Record<string, any> = {
        contents: [{ parts: [{ text: prompt }] }],
      };
      if (responseMimeType) {
        payload.generationConfig = { responseMimeType };
      }
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!response.ok) continue;
      const result: any = await response.json();
      const text = result?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return text;
    } catch (err: any) {
      console.warn(`Translation attempt with ${model} failed:`, err?.message || err);
    } finally {
      clearTimeout(timeoutId);
    }
  }
  return null;
}

function tryServeStaticAsset(distPath: string, reqPath: string, res: http.ServerResponse): boolean {
  if (reqPath === '/' || reqPath === '/index.html') return false;
  const decoded = (() => {
    try {
      return decodeURIComponent(reqPath);
    } catch {
      return reqPath;
    }
  })();
  const relativePath = decoded.replace(/^\/+/, '');
  if (!relativePath) return false;

  const fullPath = path.resolve(distPath, relativePath);
  if (!fullPath.startsWith(distPath + path.sep)) {
    return false;
  }
  if (!fs.existsSync(fullPath)) return false;
  const stat = fs.statSync(fullPath);
  if (!stat.isFile()) return false;

  const ext = path.extname(fullPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = relativePath.startsWith('assets/')
    ? 'public, max-age=31536000, immutable'
    : 'public, max-age=3600';

  const buffer = fs.readFileSync(fullPath);
  sendResponse(
    res,
    200,
    {
      'Content-Type': contentType,
      'Cache-Control': cacheControl,
      'Content-Length': String(buffer.length),
    },
    buffer
  );
  return true;
}

async function startServer() {
  const portArgIndex = process.argv.indexOf('--port');
  const portFromArg = portArgIndex !== -1 ? parseInt(process.argv[portArgIndex + 1], 10) : undefined;
  const envPort = parseInt(process.env.PORT || '', 10);
  const port = portFromArg || (!Number.isNaN(envPort) && envPort > 0 ? envPort : 3000);

  const isDev = process.env.npm_lifecycle_event === 'dev';
  const distPath = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.resolve(distPath, 'index.html'));
  let viteServer: any = null;

  if (!isDev && hasDist) {
    console.log('[Server] Production mode: Serving compiled assets from', distPath);
  } else {
    console.log('[Server] Development mode: Mounting Vite middlewares');
    const { createServer: createViteServer } = await import('vite');
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
        allowedHosts: true,
      },
      appType: 'custom',
    });
  }

  const handleRequest = async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const method = (req.method || 'GET').toUpperCase();
    const rawUrl = req.url || '/';
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl, 'http://localhost');
    } catch {
      parsedUrl = new URL('/', 'http://localhost');
    }
    const reqPath = parsedUrl.pathname;

    // CORS preflight for MCP & APIs if requested
    if (method === 'OPTIONS') {
      sendResponse(res, 204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
      });
      return;
    }

    // ==========================================
    // API ENDPOINTS
    // ==========================================

    if (method === 'POST' && reqPath === '/api/translate') {
      try {
        const body = await readJsonBody(req);
        const { text, to } = body || {};
        if (!text || typeof text !== 'string') {
          return sendJson(res, 400, { error: 'Text string is required' });
        }
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return sendJson(res, 200, { translatedText: text, fallback: true, note: 'Fallback: no API key' });
        }
        const targetLang = to === 'tr' ? 'Turkish' : 'English';
        const prompt = `You are an expert bilingual literary translator. Translate the text below into fluent, elegant ${targetLang}. \nKeep proper names, authors, and formatting intact. Return ONLY the translated text without extra explanation or quotation marks.\n\nText to translate:\n${text}`;
        const aiText = await generateTranslationWithFallback(apiKey, prompt);
        if (aiText) {
          return sendJson(res, 200, { translatedText: aiText });
        }
        return sendJson(res, 200, { translatedText: text, fallback: true });
      } catch (err: any) {
        console.error('Translation error:', err?.message || err);
        return sendJson(res, 200, { translatedText: '', fallback: true });
      }
    }

    if (method === 'POST' && reqPath === '/api/translate-batch') {
      let bodyItems: any = {};
      try {
        const body = await readJsonBody(req);
        const { items, to } = body || {};
        bodyItems = items;
        if (!items || typeof items !== 'object') {
          return sendJson(res, 400, { error: 'Items object is required' });
        }
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          return sendJson(res, 200, { translated: items, fallback: true });
        }
        const targetLang = to === 'tr' ? 'Turkish' : 'English';
        const prompt = `Translate all string values in the following JSON into natural, high-quality ${targetLang} suitable for a literary book club website. \nPreserve all keys exactly. Output strictly valid JSON matching the exact key structure.\n\nJSON:\n${JSON.stringify(items)}`;
        const aiText = await generateTranslationWithFallback(apiKey, prompt, 'application/json');
        let translated = items;
        let fallback = true;
        if (aiText) {
          try {
            translated = JSON.parse(aiText);
            fallback = false;
          } catch (parseErr) {
            console.error('Failed to parse translation JSON', parseErr);
          }
        }
        return sendJson(res, 200, { translated, ...(fallback ? { fallback: true } : {}) });
      } catch (err: any) {
        console.error('Batch translation error:', err?.message || err);
        return sendJson(res, 200, { translated: bodyItems || {}, fallback: true });
      }
    }

    if (method === 'GET' && reqPath === '/api/data') {
      const data = readStoreData();
      if (!data) {
        return sendJson(res, 404, { error: 'Store data not found' });
      }
      return sendJson(res, 200, data);
    }

    if (method === 'POST' && reqPath === '/api/data') {
      const body = await readJsonBody(req);
      const { books, members, siteContent, referrals } = body || {};
      const current = readStoreData() || {};
      const updated = {
        books: Array.isArray(books) ? books : current.books || [],
        members: Array.isArray(members) ? members : current.members || [],
        siteContent: siteContent || current.siteContent || {},
        referrals: Array.isArray(referrals) ? referrals : current.referrals || [],
      };
      const saved = writeStoreData(updated);
      return sendJson(res, 200, { success: true, data: saved });
    }

    if (method === 'POST' && reqPath === '/api/data/book') {
      const book = await readJsonBody(req);
      if (!book || !book.id) {
        return sendJson(res, 400, { error: 'Valid book object is required' });
      }
      const current = readStoreData() || { books: [], members: [] };
      const books = Array.isArray(current.books) ? [...current.books] : [];
      const index = books.findIndex((b: any) => b.id === book.id);
      if (index >= 0) books[index] = book;
      else books.unshift(book);
      if (book.isBookOfMonth) {
        books.forEach((b: any) => {
          b.isBookOfMonth = b.id === book.id;
        });
      }
      current.books = books;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, book, books, lastUpdated: saved.lastUpdated });
    }

    if (method === 'DELETE' && reqPath.startsWith('/api/data/book/')) {
      const bookId = decodeURIComponent(reqPath.slice('/api/data/book/'.length));
      const current = readStoreData() || { books: [] };
      const books = (current.books || []).filter((b: any) => b.id !== bookId);
      current.books = books;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, books, lastUpdated: saved.lastUpdated });
    }

    if (method === 'POST' && reqPath === '/api/data/member') {
      const member = await readJsonBody(req);
      if (!member || !member.id) {
        return sendJson(res, 400, { error: 'Valid member object is required' });
      }
      const current = readStoreData() || { members: [] };
      const members = Array.isArray(current.members) ? [...current.members] : [];
      const index = members.findIndex((m: any) => m.id === member.id);
      if (index >= 0) members[index] = member;
      else members.push(member);
      current.members = members;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, member, members, lastUpdated: saved.lastUpdated });
    }

    if (method === 'POST' && reqPath === '/api/data/site-content') {
      const siteContent = await readJsonBody(req);
      if (!siteContent) {
        return sendJson(res, 400, { error: 'Site content is required' });
      }
      const current = readStoreData() || {};
      current.siteContent = siteContent;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, siteContent, lastUpdated: saved.lastUpdated });
    }

    if (method === 'POST' && reqPath === '/api/data/comment') {
      const { bookId, comment } = await readJsonBody(req);
      if (!bookId || !comment) {
        return sendJson(res, 400, { error: 'bookId and comment are required' });
      }
      const current = readStoreData() || { books: [] };
      const books = (current.books || []).map((b: any) =>
        b.id === bookId ? { ...b, comments: [comment, ...(b.comments || [])] } : b
      );
      current.books = books;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, books, lastUpdated: saved.lastUpdated });
    }

    if (method === 'POST' && reqPath === '/api/data/video') {
      const { bookId, videoReview } = await readJsonBody(req);
      if (!bookId || !videoReview) {
        return sendJson(res, 400, { error: 'bookId and videoReview are required' });
      }
      const current = readStoreData() || { books: [] };
      const books = (current.books || []).map((b: any) =>
        b.id === bookId ? { ...b, videoReview } : b
      );
      current.books = books;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, books, lastUpdated: saved.lastUpdated });
    }

    if (method === 'POST' && reqPath === '/api/data/referral') {
      const referral = await readJsonBody(req);
      if (!referral || !referral.id) {
        return sendJson(res, 400, { error: 'Valid referral application is required' });
      }
      const current = readStoreData() || { referrals: [] };
      const referrals = Array.isArray(current.referrals) ? [...current.referrals] : [];
      referrals.unshift(referral);
      current.referrals = referrals;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, referral, referrals, lastUpdated: saved.lastUpdated });
    }

    const refStatusMatch = reqPath.match(/^\/api\/data\/referral\/([^/]+)\/status$/);
    if (method === 'POST' && refStatusMatch) {
      const id = decodeURIComponent(refStatusMatch[1]);
      const { status } = await readJsonBody(req);
      const current = readStoreData() || { referrals: [] };
      const referrals = (current.referrals || []).map((r: any) =>
        r.id === id ? { ...r, status } : r
      );
      current.referrals = referrals;
      const saved = writeStoreData(current);
      return sendJson(res, 200, { success: true, referrals, lastUpdated: saved.lastUpdated });
    }

    if (method === 'GET' && reqPath === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        server: 'Books & Friends API',
        store: fs.existsSync(getStoreFilePath()),
      });
    }

    if (reqPath.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API endpoint not found' });
    }

    // ==========================================
    // AGENT DISCOVERY & MACHINE-READABLE ENDPOINTS
    // ==========================================

    if (method === 'GET' && reqPath === '/robots.txt') {
      const origin = getRequestOrigin(req);
      return sendResponse(
        res,
        200,
        {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
        buildRobotsTxt(origin)
      );
    }

    if (method === 'GET' && reqPath === '/sitemap.xml') {
      const origin = getRequestOrigin(req);
      const storeData = readStoreData();
      return sendResponse(
        res,
        200,
        {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
        buildSitemapXml(origin, storeData)
      );
    }

    if (method === 'GET' && reqPath === '/llms.txt') {
      const origin = getRequestOrigin(req);
      const storeData = readStoreData();
      return sendResponse(
        res,
        200,
        {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Cache-Control': 'public, max-age=600',
        },
        buildLlmsTxt(origin, storeData)
      );
    }

    if (method === 'GET' && (reqPath === '/.well-known/mcp/server-card.json' || reqPath === '/mcp')) {
      const origin = getRequestOrigin(req);
      return sendJson(res, 200, buildMcpServerCard(origin), {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      });
    }

    if (method === 'POST' && reqPath === '/mcp') {
      const origin = getRequestOrigin(req);
      const body = await readJsonBody(req);
      const id = body?.id !== undefined ? body.id : null;
      const rpcMethod = body?.method;
      const params = body?.params || {};
      const storeData = readStoreData() || { books: [], members: [] };
      const books = Array.isArray(storeData.books) ? storeData.books : [];
      const members = Array.isArray(storeData.members) ? storeData.members : [];
      const card = buildMcpServerCard(origin);
      const corsHeaders = { 'Access-Control-Allow-Origin': '*' };

      if (rpcMethod === 'initialize') {
        return sendJson(
          res,
          200,
          {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: '2025-06-18',
              capabilities: card.capabilities,
              serverInfo: card.serverInfo,
            },
          },
          corsHeaders
        );
      }

      if (rpcMethod === 'notifications/initialized') {
        return sendResponse(res, 204, corsHeaders);
      }

      if (rpcMethod === 'ping') {
        return sendJson(res, 200, { jsonrpc: '2.0', id, result: {} }, corsHeaders);
      }

      if (rpcMethod === 'tools/list') {
        return sendJson(res, 200, { jsonrpc: '2.0', id, result: { tools: card.tools } }, corsHeaders);
      }

      if (rpcMethod === 'tools/call') {
        const toolName = params.name;
        const args = params.arguments || {};

        if (toolName === 'list_books') {
          const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
          const filtered = books.filter(
            (b: any) =>
              !q ||
              (b.title || '').toLowerCase().includes(q) ||
              (b.titleEn || '').toLowerCase().includes(q) ||
              (b.author || '').toLowerCase().includes(q) ||
              (b.genreEn || b.genre || '').toLowerCase().includes(q)
          );
          return sendJson(
            res,
            200,
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(filtered, null, 2) }],
              },
            },
            corsHeaders
          );
        }

        if (toolName === 'get_book_of_the_month') {
          const botm = books.find((b: any) => b.isBookOfMonth) || books[0] || null;
          return sendJson(
            res,
            200,
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(botm, null, 2) }],
              },
            },
            corsHeaders
          );
        }

        if (toolName === 'list_members') {
          return sendJson(
            res,
            200,
            {
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text: JSON.stringify(members, null, 2) }],
              },
            },
            corsHeaders
          );
        }

        return sendJson(
          res,
          400,
          {
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Unknown tool: ${toolName}` },
          },
          corsHeaders
        );
      }

      if (rpcMethod === 'resources/list') {
        return sendJson(
          res,
          200,
          { jsonrpc: '2.0', id, result: { resources: card.resources } },
          corsHeaders
        );
      }

      if (rpcMethod === 'resources/read') {
        const uri = String(params.uri || '');
        if (uri.endsWith('/llms.txt')) {
          return sendJson(
            res,
            200,
            {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text: buildLlmsTxt(origin, storeData) }],
              },
            },
            corsHeaders
          );
        }
        if (uri.endsWith('/api/data')) {
          return sendJson(
            res,
            200,
            {
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(storeData, null, 2) }],
              },
            },
            corsHeaders
          );
        }
        return sendJson(
          res,
          404,
          {
            jsonrpc: '2.0',
            id,
            error: { code: -32002, message: `Resource not found: ${uri}` },
          },
          corsHeaders
        );
      }

      return sendJson(
        res,
        400,
        {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${rpcMethod}` },
        },
        corsHeaders
      );
    }

    // Serve static build files in production mode
    if (!isDev && hasDist && (method === 'GET' || method === 'HEAD')) {
      if (tryServeStaticAsset(distPath, reqPath, res)) {
        return;
      }
    }

    // Dev Vite middlewares pass-through when running without dist
    if (viteServer) {
      await new Promise<void>((resolve) => {
        viteServer.middlewares(req, res, () => resolve());
      });
      if (res.writableEnded) return;
    }

    // Page Route Handler with Link Headers, Markdown Content Negotiation, SSR Metadata, and real 404s
    const origin = getRequestOrigin(req);
    const storeData = readStoreData();
    const meta = resolveRouteMeta(reqPath, storeData);

    res.setHeader('Vary', 'Accept');

    if (!meta.valid) {
      if (wantsMarkdown(req)) {
        return sendResponse(
          res,
          404,
          { 'Content-Type': 'text/markdown; charset=utf-8' },
          `# 404 — Page Not Found\n\nThe requested path \`${reqPath}\` does not exist on Books & Friends.\n\n- [Return Home](${origin}/)\n- [LLMs Summary](${origin}/llms.txt)\n`
        );
      }
      return sendResponse(
        res,
        404,
        { 'Content-Type': 'text/html; charset=utf-8' },
        `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>404 — Page Not Found — Books &amp; Friends</title>
    <meta name="robots" content="noindex" />
  </head>
  <body style="font-family:sans-serif;background:#FBFBFA;color:#1E1E1E;padding:48px 24px;text-align:center;">
    <main style="max-width:520px;margin:0 auto;">
      <h1 style="font-family:serif;font-size:36px;margin-bottom:12px;">404 — Page Not Found</h1>
      <p style="color:#57534E;margin-bottom:24px;">The page <code>${escapeHtml(reqPath)}</code> could not be found on Books &amp; Friends.</p>
      <p><a href="/" style="color:#C45B38;font-weight:600;">Return to The Collective Bookshelf</a></p>
    </main>
  </body>
</html>`
      );
    }

    res.setHeader('Link', buildLinkHeader(origin, meta.cleanPath));

    if (wantsMarkdown(req)) {
      const md = buildMarkdownForRoute(origin, meta, storeData);
      return sendResponse(res, 200, { 'Content-Type': 'text/markdown; charset=utf-8' }, md);
    }

    let template =
      !isDev && hasDist
        ? fs.readFileSync(path.resolve(distPath, 'index.html'), 'utf-8')
        : fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');

    if (viteServer) {
      template = await viteServer.transformIndexHtml(rawUrl, template);
    }

    const finalHtml = injectHtmlMetadata(template, origin, meta, storeData);
    return sendResponse(res, 200, { 'Content-Type': 'text/html; charset=utf-8' }, finalHtml);
  };

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('[Server] Request error:', err);
      if (viteServer) {
        viteServer.ssrFixStacktrace(err as Error);
      }
      if (!res.headersSent) {
        sendResponse(res, 500, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Internal Server Error');
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[Server] Books & Friends server running on port ${port}`);
    console.log(`  ➜  Local:   http://localhost:${port}/`);
    console.log(`  ➜  Network: http://0.0.0.0:${port}/`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Server] Port ${port} is currently in use, retrying in 1s...`);
      setTimeout(() => {
        server.close();
        server.listen(port, '0.0.0.0');
      }, 1000);
    } else {
      console.error('[Server] Server listen error:', err);
    }
  });

  const handleShutdown = () => {
    console.log('[Server] Gracefully closing server...');
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1000);
  };

  process.on('SIGTERM', handleShutdown);
  process.on('SIGINT', handleShutdown);
}

startServer();
