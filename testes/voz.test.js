const test = require('node:test');
const assert = require('node:assert/strict');
const { interpretar } = require('../incremento/voz');

test('interpreta os exemplos e valores falados em português brasileiro', () => {
  assert.deepEqual(interpretar('comprei uma blusa por 50 reais'), { tipo: 'despesa', descricao: 'uma blusa', centavos: 5000 });
  assert.deepEqual(interpretar('recebi meu salário de 4000'), { tipo: 'receita', descricao: 'meu salário', centavos: 400000 });
  assert.deepEqual(interpretar('Comprei uma blusa por 100 BRL.'), { tipo: 'despesa', descricao: 'uma blusa', centavos: 10000 });
  assert.equal(interpretar('paguei conta por 100,50 BRL').centavos, 10050);
  assert.equal(interpretar('recebi salário de BRL 4000').centavos, 400000);
  assert.equal(interpretar('paguei conta de luz por 50,90').centavos, 5090);
  assert.equal(interpretar('paguei conta de luz no valor de 50').descricao, 'conta de luz');
  assert.equal(interpretar('comprei camisa por cinquenta reais e trinta centavos').centavos, 5030);
  assert.equal(interpretar('recebi salário de quatro mil reais').centavos, 400000);
  assert.equal(interpretar('recebi salário de mil e quinhentos reais').centavos, 150000);
  assert.equal(interpretar('comprei café por um real').centavos, 100);
});

test('rejeita comandos ambíguos, valores incorretos e transcrições incompletas', () => {
  for (const frase of ['comprei blusa', 'paguei conta por amanhã', 'recebi salário de 0', 'paguei conta por 10 reais e 120 centavos', 'comprei sapato por vinte e trinta reais', 'comprei sapato por 100 USD', 'hello']) {
    assert.throws(() => interpretar(frase), frase);
  }
});
