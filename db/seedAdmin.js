import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from '../src/db/pool.js';

async function seedAdmin() {
  const username = process.env.INITIAL_ADMIN_USERNAME || 'admin';
  const email = process.env.INITIAL_ADMIN_EMAIL || 'admin@gpcb-local.example';
  const password = process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMe123!';

  const pool = getPool();
  const existing = await pool.query('SELECT id FROM users WHERE username = $1 OR email = $2', [
    username,
    email,
  ]);
  if (existing.rows.length > 0) {
    console.log(`Admin user "${username}" already exists.`);
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
     VALUES ($1, $2, $3, $4, 'admin', TRUE)`,
    [username, email, 'System Administrator', hash]
  );
  console.log(`Initial administrator "${username}" created successfully.`);
}

seedAdmin()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => closePool());
