const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

test('voz preenche formulário em pt-BR e só salva após confirmação', async () => {
  const diretorio = path.join(__dirname, '../incremento');
  const html = fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost:3000', runScripts: 'outside-only' });
  const { window } = dom; const chamadas = []; let reconhecimento;
  window.fetch = async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    let dados = {};
    if (url === '/api/sessao') dados = { email: 'teste@example.com' };
    if (url === '/api/categorias') dados = [{ nome: 'Roupas' }];
    if (url === '/api/interpretar-voz') dados = { tipo: 'despesa', descricao: 'uma blusa', centavos: 10000 };
    if (url.startsWith('/api/lancamentos?')) dados = { lancamentos: [], resumo: { entradas: 0, saidas: 0, saldo: 0 } };
    return { ok: true, status: 200, json: async () => dados };
  };
  window.webkitSpeechRecognition = class {
    constructor() { reconhecimento = this; }
    start() {}
  };
  for (const arquivo of ['regras.js', 'voz.js', 'app.js']) window.eval(fs.readFileSync(path.join(diretorio, arquivo), 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  window.document.getElementById('iniciar-voz').click();
  assert.equal(reconhecimento.lang, 'pt-BR');
  await reconhecimento.onresult({ results: [[{ transcript: 'Comprei uma blusa por 100 BRL.' }]] });
  const campo = (id) => window.document.getElementById(id).value;
  assert.equal(campo('tipo'), 'despesa'); assert.equal(campo('descricao'), 'uma blusa');
  assert.equal(campo('valor'), '100,00'); assert.equal(campo('categoria'), ''); assert.equal(campo('situacao'), 'paga');
  window.document.getElementById('categoria').value = 'Roupas';
  assert.equal(chamadas.filter((c) => c.url === '/api/lancamentos' && c.opcoes.method === 'POST').length, 0);
  window.document.getElementById('formulario-lancamento').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setImmediate(resolve));
  const envio = chamadas.find((c) => c.url === '/api/lancamentos' && c.opcoes.method === 'POST');
  assert.equal(JSON.parse(envio.opcoes.body).valor, '100,00');
  dom.window.close();
});

test('mantém os campos existentes quando a interpretação falha', async () => {
  const diretorio = path.join(__dirname, '../incremento');
  const dom = new JSDOM(fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8'), { url: 'http://localhost:3000', runScripts: 'outside-only' });
  const { window } = dom; let reconhecimento;
  window.fetch = async (url) => {
    if (url === '/api/interpretar-voz') return { ok: false, status: 429, json: async () => ({ erro: 'Limite atingido.' }) };
    const dados = url === '/api/sessao' ? { email: 'teste@example.com' } : url === '/api/categorias' ? [] : { lancamentos: [], resumo: { entradas: 0, saidas: 0, saldo: 0 } };
    return { ok: true, status: 200, json: async () => dados };
  };
  window.webkitSpeechRecognition = class { constructor() { reconhecimento = this; } start() {} };
  for (const arquivo of ['regras.js', 'voz.js', 'app.js']) window.eval(fs.readFileSync(path.join(diretorio, arquivo), 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  window.document.getElementById('descricao').value = 'Preenchido anteriormente';
  window.document.getElementById('iniciar-voz').click();
  await reconhecimento.onresult({ results: [[{ transcript: 'recebi salário' }]] });
  assert.equal(window.document.getElementById('descricao').value, 'Preenchido anteriormente');
  assert.match(window.document.getElementById('mensagem-voz').textContent, /Limite atingido/);
  dom.window.close();
});

test('não mostra transcrição recebida depois de sair da conta', async () => {
  const diretorio = path.join(__dirname, '../incremento');
  const dom = new JSDOM(fs.readFileSync(path.join(diretorio, 'index.html'), 'utf8'), { url: 'http://localhost:3000', runScripts: 'outside-only' });
  const { window } = dom; let reconhecimento; let responder;
  window.fetch = async (url) => {
    if (url === '/api/interpretar-voz') return new Promise((resolve) => { responder = resolve; });
    if (url === '/api/logout') return { ok: true, status: 204 };
    const dados = url === '/api/sessao' ? { email: 'teste@example.com' } : url === '/api/categorias' ? [] : { lancamentos: [], resumo: { entradas: 0, saidas: 0, saldo: 0 } };
    return { ok: true, status: 200, json: async () => dados };
  };
  window.webkitSpeechRecognition = class { constructor() { reconhecimento = this; } start() {} };
  for (const arquivo of ['regras.js', 'voz.js', 'app.js']) window.eval(fs.readFileSync(path.join(diretorio, arquivo), 'utf8'));
  await new Promise((resolve) => setImmediate(resolve));
  window.document.getElementById('iniciar-voz').click();
  const interpretacao = reconhecimento.onresult({ results: [[{ transcript: 'Informação privada' }]] });
  window.document.getElementById('sair').click();
  await new Promise((resolve) => setImmediate(resolve));
  responder({ ok: true, status: 200, json: async () => ({ tipo: 'receita', descricao: 'Informação privada', centavos: 100 }) });
  await interpretacao;
  assert.equal(window.document.getElementById('descricao').value, '');
  assert.doesNotMatch(window.document.getElementById('mensagem-voz').textContent, /Informação privada/);
  dom.window.close();
});
