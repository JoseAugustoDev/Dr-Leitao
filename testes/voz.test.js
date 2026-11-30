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

test('interpreta frases naturais com o valor antes ou depois da descrição', () => {
  assert.deepEqual(interpretar('Ganhei na loteria o valore de 1000000'), { tipo: 'receita', descricao: 'loteria', centavos: 100000000 });
  assert.deepEqual(interpretar('Recebi dividendo de 45000'), { tipo: 'receita', descricao: 'dividendo', centavos: 4500000 });
  assert.deepEqual(interpretar('Vendi meu carro por 60000'), { tipo: 'receita', descricao: 'meu carro', centavos: 6000000 });
  assert.deepEqual(interpretar('Hoje eu gastei 50 reais no mercado'), { tipo: 'despesa', descricao: 'mercado', centavos: 5000 });
  assert.deepEqual(interpretar('Recebi 4 mil reais de salário'), { tipo: 'receita', descricao: 'salário', centavos: 400000 });
});

test('rejeita comandos ambíguos, valores incorretos e transcrições incompletas', () => {
  for (const frase of ['comprei blusa', 'paguei conta por amanhã', 'recebi salário de 0', 'paguei conta por 10 reais e 120 centavos', 'comprei sapato por vinte e trinta reais', 'comprei sapato por 100 USD', 'não vendi meu carro por 5000', 'gastei -50 reais em roupas', 'paguei 20 no almoço e 30 no jantar', 'hello']) {
    assert.throws(() => interpretar(frase), frase);
  }
});
