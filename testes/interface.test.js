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
  reconhecimento.onresult({ results: [[{ transcript: 'Comprei uma blusa por 100 BRL.' }]] });
  const campo = (id) => window.document.getElementById(id).value;
  assert.equal(campo('tipo'), 'despesa'); assert.equal(campo('descricao'), 'uma blusa');
  assert.equal(campo('valor'), '100,00'); assert.equal(campo('categoria'), ''); assert.equal(campo('situacao'), 'paga');
  window.document.getElementById('categoria').value = 'Roupas';
  assert.equal(chamadas.filter((c) => c.opcoes.method === 'POST').length, 0);
  window.document.getElementById('formulario-lancamento').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((resolve) => setImmediate(resolve));
  const envio = chamadas.find((c) => c.url === '/api/lancamentos' && c.opcoes.method === 'POST');
  assert.equal(JSON.parse(envio.opcoes.body).valor, '100,00');
  dom.window.close();
});
