// Executes only against the locally running app and deletes the test account it creates.
const { randomUUID, randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:3000';
const email = `teste-${randomUUID()}@example.com`;
const senha = randomBytes(24).toString('base64url');
let cookie = '';
let criada = false;
async function chamada(caminho, { metodo = 'GET', corpo } = {}) {
  const headers = { 'X-Requested-With': 'DrLeitao', 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const resposta = await fetch(`${base}${caminho}`, { method: metodo, headers, body: corpo ? JSON.stringify(corpo) : undefined });
  const novoCookie = resposta.headers.get('set-cookie');
  if (novoCookie) cookie = novoCookie.split(';')[0];
  return resposta;
}
async function principal() {
  const cadastro = await chamada('/api/cadastro', { metodo: 'POST', corpo: { email, senha, nome: 'Teste temporário', nascimento: '2000-01-01' } });
  assert.equal(cadastro.status, 201, 'cadastro'); criada = true;
  console.log('Cadastro e sessão: HTTP 201');
  const item = { tipo: 'despesa', descricao: 'Teste de integração', valor: '50', data: '2026-11-29', categoria: 'Teste', situacao: 'paga' };
  assert.equal((await chamada('/api/categorias', { metodo: 'POST', corpo: { nome: 'Teste' } })).status, 201);
  const gravar = await chamada('/api/lancamentos', { metodo: 'POST', corpo: item });
  assert.equal(gravar.status, 201, 'gravação');
  const listar = await chamada('/api/lancamentos');
  const dados = await listar.json();
  assert.equal(listar.status, 200); assert.equal(dados.lancamentos.length, 1); assert.equal(dados.resumo.saldo, -5000);
  console.log('Persistência e saldo no PostgreSQL: HTTP 201/200, saldo -5000 centavos');
  const sessao = await chamada('/api/sessao'); assert.equal(sessao.status, 200);
  console.log('Restauração da sessão: HTTP 200');
  const sair = await chamada('/api/logout', { metodo: 'POST' }); assert.equal(sair.status, 204);
  const entrar = await chamada('/api/login', { metodo: 'POST', corpo: { email, senha } }); assert.equal(entrar.status, 200);
  assert.equal((await chamada('/api/lancamentos')).status, 200);
  console.log('Saída e novo login: HTTP 204/200');
}
principal().catch((error) => { console.error('Falha no teste:', error.message); process.exitCode = 1; }).finally(async () => {
  if (!criada) return;
  try {
    const resposta = await chamada('/api/conta', { metodo: 'DELETE', corpo: { senha } });
    assert.equal(resposta.status, 204); console.log('Conta de teste e lançamentos removidos: HTTP 204');
  } catch (error) { console.error('Não foi possível remover a conta de teste:', error.message); process.exitCode = 1; }
});
