(function (ambiente) {
  'use strict';
  const unidades = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezassete: 17, dezessete: 17, dezoito: 18, dezenove: 19 };
  const dezenas = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
  const centenas = { cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900 };
  const limpar = (texto) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  function grupo(texto) {
    if (/^\d+$/.test(texto)) return Number(texto);
    const partes = texto.split(' e ');
    if (partes.length > 3 || partes.some((p) => !p)) return NaN;
    let total = 0; let anterior = 1000;
    for (const parte of partes) {
      let valor; let ordem;
      if (Object.hasOwn(centenas, parte)) { valor = centenas[parte]; ordem = 100; }
      else if (Object.hasOwn(dezenas, parte)) { valor = dezenas[parte]; ordem = 10; }
      else if (Object.hasOwn(unidades, parte)) { valor = unidades[parte]; ordem = 1; }
      else return NaN;
      if (ordem >= anterior || (anterior === 10 && valor >= 10) || (total === 100 && partes[0] === 'cem')) return NaN;
      anterior = ordem; total += valor;
    }
    return total;
  }
  function inteiro(texto) {
    if (/milhao|milhoes/.test(texto)) return NaN;
    const partes = texto.split(/(?:^|\s+)mil(?:\s+e)?\s*/);
    if (partes.length === 1) return texto === 'mil' ? 1000 : grupo(texto);
    if (partes.length !== 2) return NaN;
    const milhares = partes[0] ? grupo(partes[0]) : 1;
    const resto = partes[1] ? grupo(partes[1]) : 0;
    return milhares > 0 && milhares < 1000 && resto >= 0 && resto < 1000 ? milhares * 1000 + resto : NaN;
  }
  function valorEmCentavos(texto) {
    texto = limpar(texto).replace(/^(?:r\$|brl)\s*/, '').replace(/[.!?]+$/, '').trim();
    const separado = texto.match(/^(.*?)\s+(?:real|reais|brl)(?:\s+e\s+(.+?)\s+centavos?)?$/);
    if (separado) {
      if (!separado[2] && /^\d+[,.]\d{1,2}$/.test(separado[1])) return valorEmCentavos(separado[1]);
      const reais = inteiro(separado[1]);
      const centavos = separado[2] ? inteiro(separado[2]) : 0;
      return Number.isSafeInteger(reais) && Number.isSafeInteger(centavos) && centavos >= 0 && centavos < 100 ? reais * 100 + centavos : NaN;
    }
    if (/^\d+[,.]\d{1,2}$/.test(texto)) {
      const [reais, decimais] = texto.replace(',', '.').split('.');
      return Number(reais) * 100 + Number(decimais.padEnd(2, '0'));
    }
    return inteiro(texto) * 100;
  }
  function interpretar(frase) {
    if (typeof frase !== 'string') throw new Error('Não foi possível entender o comando.');
    const comando = frase.trim().match(/^(comprei|gastei|paguei|recebi|ganhei)\s+(.+)$/i);
    if (!comando) throw new Error('Use, por exemplo: comprei uma blusa por 50 reais.');
    const partes = comando[2].match(/^(.+?)\s+no valor de\s+(.+)$/i) || comando[2].match(/^(.+)\s+(?:por|de)\s+(.+)$/i);
    if (!partes) throw new Error('Informe uma descrição e um valor, por exemplo: recebi salário de 4000.');
    const centavos = valorEmCentavos(partes[2]);
    if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > 100000000000) throw new Error('Não foi possível identificar um valor válido.');
    const descricao = partes[1].trim();
    if (!descricao || descricao.length > 80) throw new Error('Não foi possível identificar a descrição.');
    return { tipo: /^(recebi|ganhei)$/i.test(comando[1]) ? 'receita' : 'despesa', descricao, centavos };
  }
  const api = { interpretar, valorEmCentavos };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else ambiente.VozLancamento = api;
})(globalThis);
