import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getPublicCalculatorConfig } from './src/config/calculatorConfig.js';
import { calculateConsentFee } from './src/services/feeCalculator.js';
import { getDiscountRows, setDiscountPercent } from './src/services/discountStore.js';
import { isDatabaseConfigured } from './src/db/pool.js';
import {
  loginUser,
  getSessionUser,
  logoutSession,
  listUsers,
  createUser,
  updateUser,
} from './src/services/authService.js';
import {
  createApplication,
  getApplicationById,
  updateApplication,
  deleteApplication,
  listApplications,
  getDashboardStats,
  listAuditLogs,
} from './src/services/applicationService.js';
import {
  generateWorkbookBuffer,
  runExcelSync,
  getExcelSyncStatus,
  startExcelSyncWorker,
} from './src/services/excelSyncService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  const maxBytes = 64 * 1024;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      throw new Error('Request payload too large');
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

async function serveStaticFile(res, requestPath) {
  const normalizedPath = requestPath === '/' ? '/index.html' : requestPath;
  const safePath = path.normalize(normalizedPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const fileStats = await fs.stat(fullPath);
    if (!fileStats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(fullPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
}

export async function handleRequest(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/config') {
    sendJson(res, 200, getPublicCalculatorConfig());
    return;
  }

  // State Discount (admin page). Anyone can read; editing needs the admin password when
  // the ADMIN_PASSWORD environment variable is set (open when it is not set, e.g. local use).
  if (url.pathname === '/api/discounts') {
    const adminPassword = process.env.ADMIN_PASSWORD || '';
    if (req.method === 'GET' && url.pathname === '/admin') {
    await serveStaticFile(res, '/admin.html');
    return;
  }

  // Public application submission (write-only; no public read access)
  if (req.method === 'POST' && url.pathname === '/api/applications') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const outcome = await createApplication(body, null);
      if (!outcome.ok) {
        sendJson(res, outcome.status, { ok: false, errors: outcome.errors });
        return;
      }
      runExcelSync().catch(() => {});
      sendJson(res, 201, {
        ok: true,
        applicationUid: outcome.application.application_uid,
        id: outcome.application.id,
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // Authentication endpoints
  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const result = await loginUser({
        username: body.username,
        password: body.password,
        ipAddress: req.socket?.remoteAddress,
        userAgent: req.headers?.['user-agent'],
      });
      if (!result.ok) {
        sendJson(res, result.status, { ok: false, error: result.error });
        return;
      }
      const payload = JSON.stringify({ ok: true, user: result.user });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
        'Set-Cookie': result.cookie,
      });
      res.end(payload);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    const cookie = isDatabaseConfigured() ? await logoutSession(req) : '';
    const payload = JSON.stringify({ ok: true });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    });
    res.end(payload);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/change-password') {
    const user = await getSessionUser(req);
    if (!user) return sendJson(res, 401, { ok: false, error: 'Authentication required.' });
    try {
      const body = await readJsonBody(req);
      const { currentPassword, newPassword } = body;
      if (!currentPassword || !newPassword || newPassword.length < 4) {
        return sendJson(res, 400, { ok: false, error: 'Current password and new password (min 4 chars) are required.' });
      }
      const bcrypt = (await import('bcryptjs')).default;
      const { getPool } = await import('./src/db/pool.js');
      const { rows } = await getPool().query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
      if (rows.length === 0 || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
        return sendJson(res, 401, { ok: false, error: 'Current password is incorrect.' });
      }
      const newHash = await bcrypt.hash(newPassword, 12);
      await getPool().query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, user.id]);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 200, { authenticated: false, databaseConfigured: false });
      return;
    }
    const user = await getSessionUser(req);
    sendJson(res, 200, { authenticated: Boolean(user), user, databaseConfigured: true });
    return;
  }

  // Private Admin APIs (require authenticated session)
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      return;
    }

    try {
      if (req.method === 'GET' && url.pathname === '/api/admin/stats') {
        sendJson(res, 200, await getDashboardStats());
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/applications') {
        const data = await listApplications({
          sectorCode: url.searchParams.get('sector') || '',
          search: url.searchParams.get('search') || '',
          status: url.searchParams.get('status') || '',
          dateFrom: url.searchParams.get('dateFrom') || '',
          dateTo: url.searchParams.get('dateTo') || '',
          page: url.searchParams.get('page') || 1,
          limit: url.searchParams.get('limit') || 20,
        });
        sendJson(res, 200, data);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/applications') {
        const body = await readJsonBody(req);
        const outcome = await createApplication(body, user);
        if (!outcome.ok) {
          sendJson(res, outcome.status, { ok: false, errors: outcome.errors });
          return;
        }
        runExcelSync().catch(() => {});
        sendJson(res, 201, { ok: true, application: outcome.application });
        return;
      }

      const statusMatch = url.pathname.match(/^\/api\/admin\/applications\/([0-9a-f-]{36})\/status$/i);
      if (statusMatch && req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const allowed = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'];
        if (!allowed.includes(body.status)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid status.' });
        }
        const { getPool } = await import('./src/db/pool.js');
        await getPool().query(
          `UPDATE applications SET status = $1, updated_at = NOW(), modified_by = $2 WHERE id = $3`,
          [body.status, user.id, statusMatch[1]]
        );
        runExcelSync().catch(() => {});
        return sendJson(res, 200, { ok: true });
      }

      const appMatch = url.pathname.match(/^\/api\/admin\/applications\/([0-9a-f-]{36})$/i);
      if (appMatch) {
        const appId = appMatch[1];
        if (req.method === 'GET') {
          const app = await getApplicationById(appId);
          if (!app) return sendJson(res, 404, { ok: false, error: 'Not found.' });
          return sendJson(res, 200, app);
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const outcome = await updateApplication(appId, body, user);
          if (!outcome.ok) {
            return sendJson(res, outcome.status, outcome);
          }
          runExcelSync().catch(() => {});
          return sendJson(res, 200, { ok: true, application: outcome.application });
        }
        if (req.method === 'DELETE') {
          if (user.role !== 'admin') {
            return sendJson(res, 403, { ok: false, error: 'Only administrators can delete records.' });
          }
          const outcome = await deleteApplication(appId, user);
          if (!outcome.ok) return sendJson(res, outcome.status, outcome);
          runExcelSync().catch(() => {});
          return sendJson(res, 200, { ok: true });
        }
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/audit-logs') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        sendJson(res, 200, { items: await listAuditLogs(100) });
        return;
      }

      if (url.pathname === '/api/admin/users') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        if (req.method === 'GET') {
          return sendJson(res, 200, { items: await listUsers() });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const created = await createUser(body);
          return sendJson(res, 201, { ok: true, user: created });
        }
      }

      const userMatch = url.pathname.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/i);
      if (userMatch && req.method === 'PUT') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        const body = await readJsonBody(req);
        const updated = await updateUser(userMatch[1], body);
        return sendJson(res, 200, { ok: true, user: updated });
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/excel/status') {
        return sendJson(res, 200, await getExcelSyncStatus());
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/excel/sync') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        return sendJson(res, 200, await runExcelSync());
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/excel/download') {
        const sector = url.searchParams.get('sector') || null;
        const buffer = await generateWorkbookBuffer(sector);
        const filename = sector ? `GPCB_${sector}.xlsx` : 'GPCB_Database.xlsx';
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': buffer.length,
        });
        res.end(buffer);
        return;
      }
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
      return;
    }
  }

  if (req.method === 'GET') {
      sendJson(res, 200, { passwordRequired: Boolean(adminPassword), discounts: getDiscountRows() });
      return;
    }
    if (req.method === 'PUT') {
      try {
        if (adminPassword && req.headers?.['x-admin-password'] !== adminPassword) {
          sendJson(res, 401, { ok: false, error: 'Incorrect or missing admin password.' });
          return;
        }
        const body = await readJsonBody(req);
        setDiscountPercent(body.activityType, body.percent);
        sendJson(res, 200, { ok: true, discounts: getDiscountRows() });
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof SyntaxError ? 'Invalid JSON request body.' : err.message,
        });
      }
      return;
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/calculate-fee') {
    try {
      const body = await readJsonBody(req);
      const outcome = calculateConsentFee(body);
      sendJson(res, outcome.valid ? 200 : 400, outcome);
    } catch (err) {
      sendJson(res, 400, {
        valid: false,
        errors: {
          form:
            err instanceof SyntaxError
              ? 'Invalid JSON request body.'
              : err.message,
        },
      });
    }
    return;
  }

  if (req.method === 'GET' && url.pathname === '/admin') {
    await serveStaticFile(res, '/admin.html');
    return;
  }

  // Public application submission (write-only; no public read access)
  if (req.method === 'POST' && url.pathname === '/api/applications') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const outcome = await createApplication(body, null);
      if (!outcome.ok) {
        sendJson(res, outcome.status, { ok: false, errors: outcome.errors });
        return;
      }
      runExcelSync().catch(() => {});
      sendJson(res, 201, {
        ok: true,
        applicationUid: outcome.application.application_uid,
        id: outcome.application.id,
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // Authentication endpoints
  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const result = await loginUser({
        username: body.username,
        password: body.password,
        ipAddress: req.socket?.remoteAddress,
        userAgent: req.headers?.['user-agent'],
      });
      if (!result.ok) {
        sendJson(res, result.status, { ok: false, error: result.error });
        return;
      }
      const payload = JSON.stringify({ ok: true, user: result.user });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(payload),
        'Set-Cookie': result.cookie,
      });
      res.end(payload);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    const cookie = isDatabaseConfigured() ? await logoutSession(req) : '';
    const payload = JSON.stringify({ ok: true });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
    });
    res.end(payload);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/change-password') {
    const user = await getSessionUser(req);
    if (!user) return sendJson(res, 401, { ok: false, error: 'Authentication required.' });
    try {
      const body = await readJsonBody(req);
      const { currentPassword, newPassword } = body;
      if (!currentPassword || !newPassword || newPassword.length < 4) {
        return sendJson(res, 400, { ok: false, error: 'Current password and new password (min 4 chars) are required.' });
      }
      const bcrypt = (await import('bcryptjs')).default;
      const { getPool } = await import('./src/db/pool.js');
      const { rows } = await getPool().query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
      if (rows.length === 0 || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
        return sendJson(res, 401, { ok: false, error: 'Current password is incorrect.' });
      }
      const newHash = await bcrypt.hash(newPassword, 12);
      await getPool().query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, user.id]);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 200, { authenticated: false, databaseConfigured: false });
      return;
    }
    const user = await getSessionUser(req);
    sendJson(res, 200, { authenticated: Boolean(user), user, databaseConfigured: true });
    return;
  }

  // Private Admin APIs (require authenticated session)
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isDatabaseConfigured()) {
      sendJson(res, 503, { ok: false, error: 'Cloud database is not configured yet.' });
      return;
    }
    const user = await getSessionUser(req);
    if (!user) {
      sendJson(res, 401, { ok: false, error: 'Authentication required.' });
      return;
    }

    try {
      if (req.method === 'GET' && url.pathname === '/api/admin/stats') {
        sendJson(res, 200, await getDashboardStats());
        return;
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/applications') {
        const data = await listApplications({
          sectorCode: url.searchParams.get('sector') || '',
          search: url.searchParams.get('search') || '',
          status: url.searchParams.get('status') || '',
          dateFrom: url.searchParams.get('dateFrom') || '',
          dateTo: url.searchParams.get('dateTo') || '',
          page: url.searchParams.get('page') || 1,
          limit: url.searchParams.get('limit') || 20,
        });
        sendJson(res, 200, data);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/applications') {
        const body = await readJsonBody(req);
        const outcome = await createApplication(body, user);
        if (!outcome.ok) {
          sendJson(res, outcome.status, { ok: false, errors: outcome.errors });
          return;
        }
        runExcelSync().catch(() => {});
        sendJson(res, 201, { ok: true, application: outcome.application });
        return;
      }

      const statusMatch = url.pathname.match(/^\/api\/admin\/applications\/([0-9a-f-]{36})\/status$/i);
      if (statusMatch && req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const allowed = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED'];
        if (!allowed.includes(body.status)) {
          return sendJson(res, 400, { ok: false, error: 'Invalid status.' });
        }
        const { getPool } = await import('./src/db/pool.js');
        await getPool().query(
          `UPDATE applications SET status = $1, updated_at = NOW(), modified_by = $2 WHERE id = $3`,
          [body.status, user.id, statusMatch[1]]
        );
        runExcelSync().catch(() => {});
        return sendJson(res, 200, { ok: true });
      }

      const appMatch = url.pathname.match(/^\/api\/admin\/applications\/([0-9a-f-]{36})$/i);
      if (appMatch) {
        const appId = appMatch[1];
        if (req.method === 'GET') {
          const app = await getApplicationById(appId);
          if (!app) return sendJson(res, 404, { ok: false, error: 'Not found.' });
          return sendJson(res, 200, app);
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const outcome = await updateApplication(appId, body, user);
          if (!outcome.ok) {
            return sendJson(res, outcome.status, outcome);
          }
          runExcelSync().catch(() => {});
          return sendJson(res, 200, { ok: true, application: outcome.application });
        }
        if (req.method === 'DELETE') {
          if (user.role !== 'admin') {
            return sendJson(res, 403, { ok: false, error: 'Only administrators can delete records.' });
          }
          const outcome = await deleteApplication(appId, user);
          if (!outcome.ok) return sendJson(res, outcome.status, outcome);
          runExcelSync().catch(() => {});
          return sendJson(res, 200, { ok: true });
        }
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/audit-logs') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        sendJson(res, 200, { items: await listAuditLogs(100) });
        return;
      }

      if (url.pathname === '/api/admin/users') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        if (req.method === 'GET') {
          return sendJson(res, 200, { items: await listUsers() });
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const created = await createUser(body);
          return sendJson(res, 201, { ok: true, user: created });
        }
      }

      const userMatch = url.pathname.match(/^\/api\/admin\/users\/([0-9a-f-]{36})$/i);
      if (userMatch && req.method === 'PUT') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        const body = await readJsonBody(req);
        const updated = await updateUser(userMatch[1], body);
        return sendJson(res, 200, { ok: true, user: updated });
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/excel/status') {
        return sendJson(res, 200, await getExcelSyncStatus());
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/excel/sync') {
        if (user.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Administrator access required.' });
        }
        return sendJson(res, 200, await runExcelSync());
      }

      if (req.method === 'GET' && url.pathname === '/api/admin/excel/download') {
        const sector = url.searchParams.get('sector') || null;
        const buffer = await generateWorkbookBuffer(sector);
        const filename = sector ? `GPCB_${sector}.xlsx` : 'GPCB_Database.xlsx';
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Content-Length': buffer.length,
        });
        res.end(buffer);
        return;
      }
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
      return;
    }
  }

  if (req.method === 'GET') {
    await serveStaticFile(res, url.pathname);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
}

export function createAppServer() {
  return http.createServer(handleRequest);
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const port = Number(process.env.PORT) || 3000;
  const server = createAppServer();
  server.listen(port, () => {
    console.log(`GPCB Mini Consent Fee Calculator running at http://localhost:${port}`);
    startExcelSyncWorker();
  });
}
