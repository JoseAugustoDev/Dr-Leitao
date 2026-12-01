const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { Pool } = require('pg');
const request = require('supertest');
const { criarApp } = require('../servidor/app');
const { migrate } = require('../servidor/migrate');

test('contas, lançamentos, filtros, importação e exclusão mantêm isolamento', async (t) => {
  const real = Boolean(process.env.TEST_DATABASE_URL);
  let pool;
  if (real) {
    pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  } else {
    const db = new PGlite();
    const query = (sql, params, callback) => {
      if (typeof params === 'function') { callback = params; params = []; }
      const promise = ((sql.includes('CREATE TABLE IF NOT EXISTS usuarios') || sql.includes('ALTER TABLE usuarios')) ? db.exec(sql).then((results) => results.at(-1)) : db.query(sql, params || []))
        .then((result) => ({ ...result, rowCount: /^\s*SELECT\b/i.test(sql) ? result.rows.length : (result.affectedRows ?? result.rows.length) }));
      if (callback) { promise.then((result) => callback(null, result), callback); return; }
      return promise;
    };
    pool = { query, connect: async () => ({ query, release() {} }), end: () => db.close() };
  }
  t.after(() => pool.end());
  await migrate(pool);
  await pool.query('TRUNCATE sessoes, lancamentos, categorias, usuarios');
  const app = criarApp({ pool, secret: 'segredo-de-teste-com-mais-de-32-caracteres', interpretarVoz: async (texto) => {
    if (texto === 'ambíguo') throw new Error('ambiguo');
    if (texto === 'limite') throw new Error('limite');
    return { tipo: 'receita', descricao: 'dividendo', centavos: 4500000 };
  } });
  const primeiro = request.agent(app); const segundo = request.agent(app); const primeiraOutraSessao = request.agent(app);
  const enviar = (agente, metodo, url) => agente[metodo](url).set('X-Requested-With', 'DrLeitao');
  const criar = (agente, email) => enviar(agente, 'post', '/api/cadastro').send({ email, senha: 'senha12345', nome: 'Pessoa Teste', nascimento: '2000-01-01' });
  assert.equal((await primeiro.get('/api/lancamentos')).status, 401);
  assert.equal((await enviar(primeiro, 'post', '/api/interpretar-voz').send({ texto: 'teste' })).status, 401);
  assert.equal((await primeiro.post('/api/cadastro').send({})).status, 403);
  assert.equal((await enviar(request.agent(app), 'post', '/api/cadastro').send({ email: 'novo@example.com', senha: 'senha12345', nome: 'Teste', nascimento: '2026-02-30' })).status, 400);
  assert.equal((await criar(primeiro, 'primeiro@example.com')).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/interpretar-voz').send({ texto: '' })).status, 400);
  assert.equal((await enviar(primeiro, 'post', '/api/interpretar-voz').send({ texto: 'ambíguo' })).status, 422);
  assert.equal((await enviar(primeiro, 'post', '/api/interpretar-voz').send({ texto: 'limite' })).status, 429);
  assert.deepEqual((await enviar(primeiro, 'post', '/api/interpretar-voz').send({ texto: 'recebi dividendo' })).body, { tipo: 'receita', descricao: 'dividendo', centavos: 4500000 });
  assert.equal((await criar(segundo, 'segundo@example.com')).status, 201);
  assert.equal((await criar(request.agent(app), 'primeiro@example.com')).status, 409);
  assert.equal((await enviar(primeiraOutraSessao, 'post', '/api/login').send({ email: 'primeiro@example.com', senha: 'senha12345' })).status, 200);
  const receita = { tipo: 'receita', descricao: 'Salário', valor: '4000', data: '2026-11-01', categoria: '' };
  const despesa = { tipo: 'despesa', descricao: 'Blusa', valor: '50', data: '2026-11-02', categoria: 'Roupas', situacao: 'paga' };
  const pendente = { ...despesa, descricao: 'Conta', valor: '10', situacao: 'pendente', categoria: 'Casa' };
  assert.equal((await enviar(primeiro, 'post', '/api/categorias').send({ nome: 'Roupas' })).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/categorias').send({ nome: 'Casa' })).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/categorias').send({ nome: 'Casa' })).status, 409);
  assert.equal((await segundo.get('/api/categorias')).body.length, 0);
  assert.equal((await enviar(segundo, 'post', '/api/lancamentos').send(despesa)).status, 400);
  assert.equal((await enviar(primeiro, 'post', '/api/lancamentos').send(receita)).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/lancamentos').send(despesa)).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/lancamentos').send(pendente)).status, 201);
  assert.equal((await enviar(primeiro, 'post', '/api/lancamentos').send({ ...despesa, valor: '-1' })).status, 400);
  const lista = await primeiro.get('/api/lancamentos');
  assert.equal(lista.status, 200);
  assert.deepEqual(lista.body.resumo, { entradas: 400000, saidas: 5000, saldo: 395000 });
  assert.equal((await segundo.get('/api/lancamentos')).body.lancamentos.length, 0);
  assert.equal((await enviar(segundo, 'post', '/api/lancamentos').send(receita)).status, 201);
  const categoria = await primeiro.get('/api/lancamentos?categoria=roupas');
  assert.equal(categoria.body.lancamentos.length, 1);
  assert.equal(categoria.body.resumo.saldo, -5000);
  assert.equal((await primeiro.get('/api/lancamentos?mes=2026-10')).body.lancamentos.length, 0);
  assert.equal((await primeiro.get('/api/lancamentos?mes=2026-11')).body.lancamentos.length, 3);
  assert.equal((await primeiro.get('/api/lancamentos?mes=2026-13')).status, 400);
  const legado = [{ id: 'legado-1', tipo: 'despesa', descricao: 'Mercado', centavos: 12345, data: '2026-11-03', categoria: 'Casa', situacao: 'paga' }];
  assert.deepEqual((await enviar(primeiro, 'post', '/api/importacao').send({ lancamentos: legado })).body, { importados: 1, ignorados: 0 });
  const repetida = await enviar(primeiro, 'post', '/api/importacao').send({ lancamentos: legado });
  assert.deepEqual(repetida.body, { importados: 0, ignorados: 1 });
  assert.equal((await primeiro.get('/api/lancamentos')).body.lancamentos.length, 4);
  assert.equal((await enviar(primeiro, 'post', '/api/importacao').send({ lancamentos: [legado[0], { ...legado[0], id: 'erro', centavos: -1 }] })).status, 400);
  assert.equal((await enviar(primeiro, 'delete', '/api/conta').send({ senha: 'errada' })).status, 401);
  assert.equal((await enviar(primeiro, 'delete', '/api/conta').send({ senha: 'senha12345' })).status, 204);
  assert.equal((await pool.query('SELECT * FROM usuarios WHERE email = $1', ['primeiro@example.com'])).rowCount, 0);
  assert.equal((await pool.query('SELECT * FROM lancamentos')).rowCount, 1);
  assert.equal((await primeiro.get('/api/lancamentos')).status, 401);
  assert.equal((await primeiraOutraSessao.get('/api/sessao')).status, 401);
  assert.equal((await segundo.get('/api/sessao')).status, 200);
  assert.equal((await segundo.get('/api/lancamentos')).body.lancamentos.length, 1);
  assert.equal((await enviar(segundo, 'delete', '/api/lancamentos')).status, 204);
  assert.equal((await segundo.get('/api/lancamentos')).body.lancamentos.length, 0);
  assert.equal((await enviar(segundo, 'post', '/api/logout')).status, 204);
  assert.equal((await segundo.get('/api/sessao')).status, 401);
  assert.equal((await enviar(segundo, 'post', '/api/login').send({ email: 'segundo@example.com', senha: 'senha12345' })).status, 200);
});
