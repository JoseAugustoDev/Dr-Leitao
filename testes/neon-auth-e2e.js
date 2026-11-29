// Smoke test for the requested managed Neon Auth service; uses a unique disposable identity.
const { randomUUID, randomBytes } = require('node:crypto');
const { createAuthServer } = require('@neon/auth/server');
const { Pool } = require('pg');
const email = `teste-${randomUUID()}@example.com`;
const password = randomBytes(24).toString('base64url');
const cookies = new Map();
const auth = createAuthServer({
  baseUrl: process.env.NEON_AUTH_BASE_URL,
  cookieSecret: process.env.SESSION_SECRET,
  context: () => ({
    getCookies: () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; '),
    setCookie: (name, value, options) => {
      if (options?.maxAge === 0) cookies.delete(name); else cookies.set(name, value);
    },
    getHeader: () => null,
    getOrigin: () => 'http://localhost:3000',
    getFramework: () => 'express',
  }),
});
async function run() {
  let criado = false;
  try {
    const signup = await auth.signUp.email({ name: 'Teste temporário', email, password });
    if (signup.error) throw new Error(`Cadastro Neon Auth: ${signup.error.code || 'erro'}`);
    criado = true;
    console.log('Neon Auth: cadastro realizado');
    const session = await auth.getSession();
    if (session.error || !session.data?.user) throw new Error(`Sessão Neon Auth: ${session.error?.code || 'ausente'}`);
    console.log('Neon Auth: sessão confirmada');
    if (process.env.NEON_TESTE_APENAS_CADASTRO) return;
    const logout = await auth.signOut();
    if (logout.error) throw new Error(`Saída Neon Auth: ${logout.error.code || 'erro'}`);
    const login = await auth.signIn.email({ email, password });
    if (login.error) throw new Error(`Login Neon Auth: ${login.error.code || 'erro'}`);
    const sessaoAposLogin = await auth.getSession();
    if (sessaoAposLogin.error || !sessaoAposLogin.data?.user) throw new Error(`Sessão após login: ${sessaoAposLogin.error?.code || 'ausente'}`);
    console.log('Neon Auth: saída e login confirmados');
  } finally {
    if (criado) {
      const deletion = await auth.deleteUser({ password });
      if (deletion.error) {
        console.error(`Neon Auth: exclusão não concluída (${deletion.error.code || 'erro'}: ${deletion.error.message || 'sem detalhes'}); limpando o usuário de teste diretamente.`);
        process.exitCode = 1;
        const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED });
        try {
          const result = await pool.query('DELETE FROM neon_auth."user" WHERE email = $1 AND name = $2 RETURNING id', [email, 'Teste temporário']);
          if (result.rowCount !== 1) throw new Error('conta temporária não encontrada');
          console.log('Conta temporária removida do banco.');
        } finally { await pool.end(); }
      } else console.log('Neon Auth: conta temporária removida');
    }
  }
}
run().catch((error) => { console.error(error.message); process.exitCode = 1; });
