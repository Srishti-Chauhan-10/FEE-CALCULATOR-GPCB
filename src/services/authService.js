import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getPool } from '../db/pool.js';

const SESSION_COOKIE_NAME = 'gpcb_session';
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;

function hashToken(rawToken) {
  const secret = process.env.SESSION_SECRET || 'dev-fallback-secret';
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

export function parseCookies(cookieHeader = '') {
  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

export function buildSessionCookie(rawToken, maxAgeSeconds) {
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isProd) parts.push('Secure');
  return parts.join('; ');
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export async function loginUser({ username, password, ipAddress, userAgent }) {
  const pool = getPool();
  const cleanUser = typeof username === 'string' ? username.trim() : '';
  if (!cleanUser || typeof password !== 'string' || !password) {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }

  const { rows } = await pool.query(
    `SELECT id, username, email, full_name, password_hash, role, is_active,
            failed_login_attempts, locked_until
     FROM users
     WHERE username = $1 OR email = $1`,
    [cleanUser]
  );

  if (rows.length === 0) {
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  const user = rows[0];
  if (!user.is_active) {
    return { ok: false, status: 403, error: 'Account is deactivated. Contact an administrator.' };
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    return {
      ok: false,
      status: 429,
      error: 'Too many failed login attempts. Please try again later.',
    };
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    const nextAttempts = (user.failed_login_attempts || 0) + 1;
    const lockUntil =
      nextAttempts >= MAX_FAILED_ATTEMPTS
        ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60 * 1000)
        : null;
    await pool.query(
      `UPDATE users SET failed_login_attempts = $1, locked_until = $2, updated_at = NOW() WHERE id = $3`,
      [nextAttempts, lockUntil, user.id]
    );
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  await pool.query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1`,
    [user.id]
  );

  const ttlHours = Number(process.env.SESSION_TTL_HOURS) || 24;
  const maxAgeSeconds = ttlHours * 3600;
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

  await pool.query(
    `INSERT INTO sessions (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, tokenHash, expiresAt, ipAddress || null, userAgent || null]
  );

  return {
    ok: true,
    cookie: buildSessionCookie(rawToken, maxAgeSeconds),
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    },
  };
}

export async function getSessionUser(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT u.id, u.username, u.email, u.full_name, u.role, u.is_active, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );

  if (rows.length === 0 || !rows[0].is_active) return null;
  const row = rows[0];
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
  };
}

export async function logoutSession(req) {
  const cookies = parseCookies(req.headers?.cookie || '');
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }
  return clearSessionCookie();
}

export async function listUsers() {
  const { rows } = await getPool().query(
    `SELECT id, username, email, full_name, role, is_active, created_at, updated_at
     FROM users ORDER BY created_at DESC`
  );
  return rows;
}

export async function createUser({ username, email, fullName, password, role }) {
  if (!['admin', 'staff'].includes(role)) {
    throw new Error('Role must be admin or staff.');
  }
  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await getPool().query(
    `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
     VALUES ($1, $2, $3, $4, $5, TRUE)
     RETURNING id, username, email, full_name, role, is_active, created_at`,
    [username.trim(), email.trim(), fullName.trim(), hash, role]
  );
  return rows[0];
}

export async function updateUser(userId, { fullName, role, isActive, newPassword }) {
  const pool = getPool();
  const updates = [];
  const params = [];
  let idx = 1;

  if (fullName !== undefined) {
    updates.push(`full_name = $${idx++}`);
    params.push(fullName.trim());
  }
  if (role !== undefined) {
    if (!['admin', 'staff'].includes(role)) throw new Error('Invalid role.');
    updates.push(`role = $${idx++}`);
    params.push(role);
  }
  if (isActive !== undefined) {
    updates.push(`is_active = $${idx++}`);
    params.push(Boolean(isActive));
  }
  if (newPassword) {
    if (newPassword.length < 8) throw new Error('Password must be at least 8 characters.');
    const hash = await bcrypt.hash(newPassword, 12);
    updates.push(`password_hash = $${idx++}`);
    params.push(hash);
  }
  if (updates.length === 0) throw new Error('No fields to update.');

  updates.push('updated_at = NOW()');
  params.push(userId);

  const { rows } = await pool.query(
    `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}
     RETURNING id, username, email, full_name, role, is_active, updated_at`,
    params
  );
  if (rows.length === 0) throw new Error('User not found.');
  return rows[0];
}
