const { Pool } = require('pg');
const { migrate } = require('./migrate');
const { criarApp } = require('./app');

async function iniciar() {
  if (!process.env.DATABASE_URL || !process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
    throw new Error('Configure DATABASE_URL e SESSION_SECRET com pelo menos 32 caracteres.');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const migrationPool = process.env.DATABASE_URL_UNPOOLED
    ? new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED }) : pool;
  try { await migrate(migrationPool); }
  finally { if (migrationPool !== pool) await migrationPool.end(); }
  const app = criarApp({ pool, secret: process.env.SESSION_SECRET, production: process.env.NODE_ENV === 'production' });
  app.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log(`Dr. Leitão disponível na porta ${process.env.PORT || 3000}`));
}
iniciar().catch((error) => { console.error('Falha ao iniciar:', error); process.exit(1); });
