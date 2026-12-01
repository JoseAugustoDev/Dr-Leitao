const test = require('node:test');
const assert = require('node:assert/strict');
const { criarInterpretador } = require('../servidor/interpretar-voz');
const resultado = (objeto) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(objeto) }] } }] }) });

test('envia apenas a frase ao Gemini e valida o lançamento retornado', async () => {
  let chamada;
  const interpretar = criarInterpretador({ chave: 'chave-teste', requisicao: async (url, opcoes) => { chamada = { url, opcoes }; return resultado({ compreendido: true, tipo: 'receita', descricao: ' Loteria ', centavos: 100000000 }); } });
  assert.deepEqual(await interpretar('Ganhei um milhão na loteria'), { tipo: 'receita', descricao: 'Loteria', centavos: 100000000 });
  assert.equal(chamada.opcoes.headers['x-goog-api-key'], 'chave-teste');
  assert.match(chamada.url, /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(JSON.parse(chamada.opcoes.body).contents[0].parts[0].text, 'Ganhei um milhão na loteria');
  assert.ok(!chamada.url.includes('chave-teste'));
});

test('rejeita saída ambígua, inválida e limite da API', async () => {
  for (const dados of [{ compreendido: false }, { compreendido: true, tipo: 'despesa', descricao: 'Teste', centavos: -1 }, { compreendido: true, tipo: 'outro', descricao: 'Teste', centavos: 100 }]) {
    const interpretar = criarInterpretador({ chave: 'x', requisicao: async () => resultado(dados) });
    await assert.rejects(interpretar('teste'));
  }
  await assert.rejects(criarInterpretador({ chave: 'x', requisicao: async () => ({ ok: false, status: 429 }) })('teste'), /limite/);
  await assert.rejects(criarInterpretador({ chave: 'x', requisicao: async () => ({ ok: false, status: 404 }) })('teste'), /indisponivel/);
  await assert.rejects(criarInterpretador({})('teste'), /indisponivel/);
});
