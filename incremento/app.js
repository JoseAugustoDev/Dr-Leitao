(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const CHAVE = 'dr-leitao-lancamentos-v1';
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const formulario = $('formulario-lancamento');
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function mensagem(id, texto, erro = false) { $(id).textContent = texto; $(id).classList.toggle('erro', erro); }
  async function api(url, opcoes = {}) {
    const resposta = await fetch(`/api${url}`, { credentials: 'same-origin', ...opcoes, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'DrLeitao', ...opcoes.headers } });
    if (!resposta.ok) {
      const dados = await resposta.json().catch(() => ({}));
      const erro = new Error(dados.erro || 'Não foi possível conectar ao servidor.');
      erro.status = resposta.status; throw erro;
    }
    return resposta.status === 204 ? null : resposta.json();
  }
  function atualizarCampos() {
    const despesa = $('tipo').value === 'despesa';
    $('grupo-situacao').hidden = !despesa; $('categoria').required = despesa;
    $('label-categoria').textContent = despesa ? 'Categoria' : 'Categoria (opcional)';
  }
  function resetarFormulario() { formulario.reset(); $('data').value = hoje(); atualizarCampos(); }
  function mostrarAcesso() {
    $('aplicacao').hidden = true; $('acesso').hidden = false; $('email-usuario').textContent = '';
    $('formulario-acesso').reset(); $('lista-entradas').replaceChildren(); $('lista-saidas').replaceChildren();
    $('filtro-mes').value = ''; $('filtro-categoria').value = ''; $('importar').hidden = true; $('arquivo-importacao').value = '';
    $('saldo-atual').textContent = $('total-entradas').textContent = $('total-saidas').textContent = 'R$ 0,00';
    for (const id of ['mensagem', 'mensagem-voz', 'mensagem-limpeza', 'mensagem-importacao']) mensagem(id, '');
    $('erro-dados').textContent = ''; $('erro-dados').hidden = true;
    resetarFormulario();
  }
  function verificarDadosLocais() {
    try { const dados = JSON.parse(localStorage.getItem(CHAVE) || '[]'); $('importar').hidden = !Array.isArray(dados) || dados.length === 0; }
    catch { $('importar').hidden = true; mensagem('mensagem-importacao', 'Os dados locais não puderam ser lidos. Eles continuam preservados.', true); }
  }
  async function mostrarAplicacao(usuario) {
    $('acesso').hidden = true; $('aplicacao').hidden = false; $('email-usuario').textContent = usuario.email;
    mensagem('mensagem-acesso', ''); verificarDadosLocais(); resetarFormulario(); await atualizarTela();
  }
  async function autenticar(cadastro) {
    if (!$('formulario-acesso').reportValidity()) return;
    try {
      const usuario = await api(cadastro ? '/cadastro' : '/login', { method: 'POST', body: JSON.stringify({ email: $('email').value, senha: $('senha').value }) });
      $('senha').value = ''; await mostrarAplicacao(usuario);
    } catch (e) { mensagem('mensagem-acesso', e.message, true); }
  }
  $('formulario-acesso').addEventListener('submit', (e) => { e.preventDefault(); autenticar(false); });
  $('criar-conta').addEventListener('click', () => autenticar(true));
  $('sair').addEventListener('click', async () => {
    try { await api('/logout', { method: 'POST' }); mostrarAcesso(); } catch (e) { mensagem('mensagem-limpeza', e.message, true); }
  });
  $('tipo').addEventListener('change', atualizarCampos);
  function mostrarLista(id, vazio, itens) {
    const lista = $(id); lista.replaceChildren(); $(vazio).hidden = itens.length > 0;
    for (const item of itens) {
      const li = document.createElement('li'); const detalhes = document.createElement('div');
      const descricao = document.createElement('strong'); const informacoes = document.createElement('span'); const valor = document.createElement('strong');
      li.className = 'registro'; detalhes.className = 'registro-detalhes'; valor.className = 'registro-valor';
      descricao.textContent = item.descricao;
      informacoes.textContent = `${item.data.split('-').reverse().join('/')} · ${item.categoria || 'Sem categoria'}${item.tipo === 'despesa' ? ` · ${item.situacao === 'paga' ? 'Paga' : 'Pendente'}` : ''}`;
      valor.textContent = moeda.format(item.centavos / 100); detalhes.append(descricao, informacoes); li.append(detalhes, valor); lista.append(li);
    }
  }
  async function atualizarTela() {
    try {
      const filtros = new URLSearchParams();
      if ($('filtro-mes').value) filtros.set('mes', $('filtro-mes').value);
      if ($('filtro-categoria').value.trim()) filtros.set('categoria', $('filtro-categoria').value.trim());
      const { lancamentos, resumo } = await api(`/lancamentos?${filtros}`);
      mostrarLista('lista-entradas', 'entrada-vazia', lancamentos.filter((i) => i.tipo === 'receita'));
      mostrarLista('lista-saidas', 'saida-vazia', lancamentos.filter((i) => i.tipo === 'despesa'));
      $('total-entradas').textContent = moeda.format(resumo.entradas / 100); $('total-saidas').textContent = moeda.format(resumo.saidas / 100); $('saldo-atual').textContent = moeda.format(resumo.saldo / 100);
      $('erro-dados').hidden = true;
    } catch (e) {
      if (e.status === 401) { mostrarAcesso(); mensagem('mensagem-acesso', 'Sua sessão expirou. Entre novamente.', true); return; }
      $('saldo-atual').textContent = $('total-entradas').textContent = $('total-saidas').textContent = 'Indisponível';
      $('erro-dados').textContent = `Não foi possível carregar os lançamentos: ${e.message}`; $('erro-dados').hidden = false;
    }
  }
  $('aplicar-filtros').addEventListener('click', atualizarTela);
  formulario.addEventListener('submit', async (e) => {
    e.preventDefault(); $('cadastrar').disabled = true;
    try {
      const dados = Object.fromEntries(new FormData(formulario)); RegrasLancamento.criarLancamento(dados.tipo, dados);
      await api('/lancamentos', { method: 'POST', body: JSON.stringify(dados) });
      resetarFormulario(); mensagem('mensagem', 'Lançamento cadastrado com sucesso.'); mensagem('mensagem-voz', ''); await atualizarTela();
    } catch (erro) { mensagem('mensagem', erro.message, true); } finally { $('cadastrar').disabled = false; }
  });
  $('limpar-sessao').addEventListener('click', async () => {
    if (!confirm('Apagar todos os lançamentos desta conta, inclusive os que não aparecem nos filtros? Esta ação não pode ser desfeita.')) return;
    try { await api('/lancamentos', { method: 'DELETE' }); mensagem('mensagem-limpeza', 'Lançamentos apagados.'); await atualizarTela(); }
    catch (e) { mensagem('mensagem-limpeza', e.message, true); }
  });
  $('excluir-conta').addEventListener('click', async () => {
    if (!confirm('Excluir sua conta e todos os lançamentos? Esta ação não pode ser desfeita.')) return;
    const senha = prompt('Para confirmar, informe sua senha:'); if (senha === null) return;
    try { await api('/conta', { method: 'DELETE', body: JSON.stringify({ senha }) }); mostrarAcesso(); mensagem('mensagem-acesso', 'Conta e lançamentos excluídos.'); }
    catch (e) { mensagem('mensagem-limpeza', e.message, true); }
  });
  $('importar').addEventListener('click', async () => {
    if (!confirm('Importar os lançamentos deste navegador para sua conta?')) return;
    try {
      const lancamentos = JSON.parse(localStorage.getItem(CHAVE));
      const resultado = await api('/importacao', { method: 'POST', body: JSON.stringify({ lancamentos }) });
      mensagem('mensagem-importacao', `${resultado.importados} lançamento(s) importado(s); ${resultado.ignorados} já existiam.`); await atualizarTela();
    } catch (e) { mensagem('mensagem-importacao', `Não foi possível importar: ${e.message}`, true); }
  });
  $('importar-arquivo').addEventListener('click', async () => {
    const arquivo = $('arquivo-importacao').files[0];
    if (!arquivo) { mensagem('mensagem-importacao', 'Selecione um arquivo JSON.', true); return; }
    if (arquivo.size > 256 * 1024) { mensagem('mensagem-importacao', 'O arquivo deve ter no máximo 256 KB.', true); return; }
    if (!confirm('Importar os lançamentos deste arquivo para sua conta?')) return;
    try {
      const lancamentos = JSON.parse(await arquivo.text());
      const resultado = await api('/importacao', { method: 'POST', body: JSON.stringify({ lancamentos }) });
      mensagem('mensagem-importacao', `${resultado.importados} lançamento(s) importado(s); ${resultado.ignorados} já existiam.`); await atualizarTela();
    } catch (e) { mensagem('mensagem-importacao', `Não foi possível importar: ${e.message}`, true); }
  });
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
  $('iniciar-voz').addEventListener('click', () => {
    if (!Reconhecimento) { mensagem('mensagem-voz', 'Reconhecimento indisponível neste navegador. Use o Chrome ou cadastre manualmente.', true); return; }
    const reconhecimento = new Reconhecimento(); reconhecimento.lang = 'pt-BR'; reconhecimento.continuous = false; reconhecimento.interimResults = false;
    $('iniciar-voz').disabled = true; mensagem('mensagem-voz', 'Ouvindo... Fale seu lançamento.');
    reconhecimento.onresult = (evento) => {
      const transcricao = evento.results[0][0].transcript;
      try {
        const item = VozLancamento.interpretar(transcricao);
        $('tipo').value = item.tipo; $('descricao').value = item.descricao; $('valor').value = (item.centavos / 100).toFixed(2).replace('.', ',');
        $('data').value = hoje(); $('categoria').value = item.tipo === 'despesa' ? 'Outros' : ''; $('situacao').value = 'paga'; atualizarCampos();
        mensagem('mensagem-voz', `Ouvi: “${transcricao}”. Confira e corrija os dados antes de cadastrar.`);
      } catch (e) { mensagem('mensagem-voz', `Ouvi: “${transcricao}”. ${e.message}`, true); }
    };
    reconhecimento.onerror = (evento) => {
      const explicacoes = { 'not-allowed': 'Permita o acesso ao microfone para usar a voz.', 'service-not-allowed': 'O serviço de reconhecimento não está disponível.', 'no-speech': 'Nenhuma fala foi detectada. Tente novamente.', 'audio-capture': 'Não foi possível acessar o microfone.', network: 'O reconhecimento precisa de conexão com a internet.' };
      mensagem('mensagem-voz', explicacoes[evento.error] || 'Não foi possível reconhecer a fala. Tente novamente.', true);
    };
    reconhecimento.onend = () => { $('iniciar-voz').disabled = false; };
    try { reconhecimento.start(); } catch { $('iniciar-voz').disabled = false; mensagem('mensagem-voz', 'Não foi possível iniciar o reconhecimento.', true); }
  });
  resetarFormulario();
  api('/sessao').then(mostrarAplicacao).catch((e) => { mostrarAcesso(); if (e.status !== 401) mensagem('mensagem-acesso', 'Não foi possível conectar ao servidor. Tente novamente.', true); });
})();
