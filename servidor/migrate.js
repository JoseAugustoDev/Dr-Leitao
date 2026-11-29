const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function migrate(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(873251)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (nome TEXT PRIMARY KEY, aplicada_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)');
    const dir = path.join(__dirname, 'migrations');
    for (const nome of (await fs.readdir(dir)).filter((file) => file.endsWith('.sql')).sort()) {
      const encontrada = await client.query('SELECT nome FROM migrations WHERE nome = $1', [nome]);
      if (!encontrada.rowCount) {
        await client.query(await fs.readFile(path.join(dir, nome), 'utf8'));
        await client.query('INSERT INTO migrations (nome) VALUES ($1)', [nome]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

if (require.main === module) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL });
  migrate(pool).then(() => console.log('Migrações aplicadas.')).catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => pool.end());
}
module.exports = { migrate };
