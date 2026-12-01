(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const formulario = $('formulario-lancamento');
  let versaoSessao = 0;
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
    versaoSessao++;
    $('aplicacao').hidden = true; $('acesso').hidden = false; $('cadastro-conta').hidden = true; $('email-usuario').textContent = '';
    $('formulario-acesso').reset(); $('lista-entradas').replaceChildren(); $('lista-saidas').replaceChildren();
    $('filtro-mes').value = ''; $('filtro-categoria').value = '';
    $('saldo-atual').textContent = $('total-entradas').textContent = $('total-saidas').textContent = 'R$ 0,00';
    for (const id of ['mensagem', 'mensagem-voz', 'mensagem-limpeza', 'mensagem-categoria']) mensagem(id, '');
    $('erro-dados').textContent = ''; $('erro-dados').hidden = true;
    resetarFormulario();
  }
  async function carregarCategorias() {
    const categorias = await api('/categorias');
    for (const [id, titulo] of [['categoria', 'Selecione uma categoria'], ['filtro-categoria', 'Todas']]) {
      const select = $(id); const anterior = select.value; select.replaceChildren(new Option(titulo, ''));
      for (const categoria of categorias) select.add(new Option(categoria.nome, categoria.nome));
      select.value = anterior;
    }
    $('lista-categorias').replaceChildren();
    for (const categoria of categorias) { const item = document.createElement('li'); item.textContent = categoria.nome; $('lista-categorias').append(item); }
  }
  async function mostrarAplicacao(usuario) {
    versaoSessao++;
    $('acesso').hidden = true; $('cadastro-conta').hidden = true; $('aplicacao').hidden = false; $('email-usuario').textContent = usuario.email;
    mensagem('mensagem-acesso', ''); resetarFormulario();
    try { await carregarCategorias(); await atualizarTela(); } catch (e) { $('erro-dados').textContent = e.message; $('erro-dados').hidden = false; }
  }
  async function autenticar(cadastro) {
    if (!$('formulario-acesso').reportValidity()) return;
    try {
      const usuario = await api(cadastro ? '/cadastro' : '/login', { method: 'POST', body: JSON.stringify({ email: $('email').value, senha: $('senha').value }) });
      $('senha').value = ''; await mostrarAplicacao(usuario);
    } catch (e) { mensagem('mensagem-acesso', e.message, true); }
  }
  $('formulario-acesso').addEventListener('submit', (e) => { e.preventDefault(); autenticar(false); });
  $('criar-conta').addEventListener('click', () => { $('acesso').hidden = true; $('cadastro-conta').hidden = false; $('nascimento-conta').max = hoje(); });
  $('voltar-login').addEventListener('click', mostrarAcesso);
  $('formulario-conta').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const dados = Object.fromEntries(new FormData(e.target)); const usuario = await api('/cadastro', { method: 'POST', body: JSON.stringify(dados) }); e.target.reset(); await mostrarAplicacao(usuario); }
    catch (erro) { mensagem('mensagem-conta', erro.message, true); }
  });
  $('formulario-categoria').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/categorias', { method: 'POST', body: JSON.stringify({ nome: $('nova-categoria').value }) }); e.target.reset(); await carregarCategorias(); mensagem('mensagem-categoria', 'Categoria criada.'); }
    catch (erro) { mensagem('mensagem-categoria', erro.message, true); }
  });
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
  const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
  let usarVozLocal = false;
  let interpretando = false;
  async function iniciarVoz(local = false) {
    if (!Reconhecimento) { mensagem('mensagem-voz', 'Reconhecimento indisponível neste navegador. Use o Chrome ou cadastre manualmente.', true); return; }
    const sessaoReconhecimento = versaoSessao;
    const reconhecimento = new Reconhecimento(); reconhecimento.lang = 'pt-BR'; reconhecimento.continuous = false; reconhecimento.interimResults = false;
    if (local) reconhecimento.processLocally = true;
    $('iniciar-voz').disabled = true; mensagem('mensagem-voz', 'Ouvindo... Fale seu lançamento.');
    reconhecimento.onresult = async (evento) => {
      if (interpretando || $('aplicacao').hidden || sessaoReconhecimento !== versaoSessao) return;
      interpretando = true;
      const sessaoAtual = versaoSessao;
      const transcricao = evento.results[0][0].transcript;
      mensagem('mensagem-voz', 'Interpretando a frase...');
      try {
        const item = await api('/interpretar-voz', { method: 'POST', body: JSON.stringify({ texto: transcricao }) });
        if (sessaoAtual !== versaoSessao) return;
        $('tipo').value = item.tipo; $('descricao').value = item.descricao; $('valor').value = (item.centavos / 100).toFixed(2).replace('.', ',');
        $('data').value = hoje(); $('categoria').value = ''; $('situacao').value = 'paga'; atualizarCampos();
        mensagem('mensagem-voz', `Ouvi: “${transcricao}”. Confira e corrija os dados antes de cadastrar.`);
      } catch (e) { if (sessaoAtual === versaoSessao) mensagem('mensagem-voz', `Ouvi: “${transcricao}”. ${e.message}`, true); }
      finally { interpretando = false; $('iniciar-voz').disabled = false; }
    };
    reconhecimento.onerror = async (evento) => {
      if (sessaoReconhecimento !== versaoSessao) return;
      if (evento.error === 'network' && !local && typeof Reconhecimento.available === 'function') {
        try {
          const estado = await Reconhecimento.available({ langs: ['pt-BR'], processLocally: true });
          if (estado === 'available') { usarVozLocal = true; iniciarVoz(true); return; }
          if (estado === 'downloadable' && typeof Reconhecimento.install === 'function') { $('instalar-voz').hidden = false; mensagem('mensagem-voz', 'O serviço de voz está indisponível. Instale o reconhecimento em português para tentar no dispositivo.', true); return; }
        } catch { /* browser does not support local recognition */ }
      }
      const explicacoes = { 'not-allowed': 'Permita o acesso ao microfone para usar a voz.', 'service-not-allowed': 'O serviço de reconhecimento não está disponível.', 'no-speech': 'Nenhuma fala foi detectada. Tente novamente.', 'audio-capture': 'Não foi possível acessar o microfone.', network: 'O serviço de voz deste navegador não respondeu. No Brave, tente o Google Chrome atualizado.' };
      mensagem('mensagem-voz', explicacoes[evento.error] || 'Não foi possível reconhecer a fala. Tente novamente.', true);
    };
    reconhecimento.onend = () => { if (!interpretando) $('iniciar-voz').disabled = false; };
    try { reconhecimento.start(); } catch { $('iniciar-voz').disabled = false; mensagem('mensagem-voz', 'Não foi possível iniciar o reconhecimento.', true); }
  }
  $('iniciar-voz').addEventListener('click', () => iniciarVoz(usarVozLocal));
  $('instalar-voz').addEventListener('click', async () => {
    try {
      $('instalar-voz').disabled = true; mensagem('mensagem-voz', 'Instalando reconhecimento de português...');
      const instalado = await Reconhecimento.install({ langs: ['pt-BR'], processLocally: true });
      if (!instalado) throw new Error('Não foi possível instalar o reconhecimento no dispositivo.');
      $('instalar-voz').hidden = true; mensagem('mensagem-voz', 'Instalado. Clique em ditar lançamento para usar.');
      usarVozLocal = true;
    } catch (e) { mensagem('mensagem-voz', e.message || 'Não foi possível instalar o reconhecimento.', true); }
    finally { $('instalar-voz').disabled = false; }
  });
  resetarFormulario();
  api('/sessao').then(mostrarAplicacao).catch((e) => { mostrarAcesso(); if (e.status !== 401) mensagem('mensagem-acesso', 'Não foi possível conectar ao servidor. Tente novamente.', true); });
})();
