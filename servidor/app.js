const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const express = require('express');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { criarLancamento, calcularResumo } = require('../incremento/regras');
const { criarInterpretador } = require('./interpretar-voz');

const emailValido = (email) => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const erro = (res, status, mensagem) => res.status(status).json({ erro: mensagem });
const normalizar = (linha) => ({ ...linha, centavos: Number(linha.centavos), data: typeof linha.data === 'string' ? linha.data.slice(0, 10) : linha.data.toISOString().slice(0, 10) });

function validar(dados) {
  if (!dados || typeof dados !== 'object' || typeof dados.descricao !== 'string' ||
      typeof dados.data !== 'string' || (dados.categoria != null && typeof dados.categoria !== 'string') ||
      !['string', 'number'].includes(typeof dados.valor)) throw new Error('Dados do lançamento inválidos.');
  return criarLancamento(dados.tipo, dados);
}

function criarApp({ pool, secret, production = false, store, interpretarVoz = criarInterpretador({ chave: process.env.GEMINI_API_KEY, modelo: process.env.GEMINI_MODEL }) }) {
  const app = express();
  if (production) app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], connectSrc: ["'self'"] } } }));
  app.use(express.json({ limit: '256kb' }));
  app.use(session({
    store: store || new PgStore({ pool, tableName: 'sessoes', createTableIfMissing: false }),
    secret, resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 7 * 24 * 60 * 60 * 1000 },
  }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Requested-With') !== 'DrLeitao') {
      return erro(res, 403, 'Requisição inválida.');
    }
    next();
  });
  const limiteLogin = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { erro: 'Muitas tentativas. Tente novamente mais tarde.' } });
  const autenticado = (req, res, next) => req.session.usuarioId ? next() : erro(res, 401, 'Entre na sua conta para continuar.');
  const limiteVoz = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { erro: 'Muitas interpretações. Aguarde um minuto.' } });
  const iniciarSessao = (req, id) => new Promise((resolve, reject) => req.session.regenerate((err) => {
    if (err) return reject(err);
    req.session.usuarioId = id;
    req.session.save((saveError) => saveError ? reject(saveError) : resolve());
  }));

  app.post('/api/cadastro', limiteLogin, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const senha = req.body?.senha;
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
    const nascimento = req.body?.nascimento;
    const data = typeof nascimento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nascimento) ? new Date(`${nascimento}T00:00:00Z`) : new Date(NaN);
    if (!nome || nome.length > 100 || !Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== nascimento || nascimento > new Date().toISOString().slice(0, 10)) return erro(res, 400, 'Informe nome e data de nascimento válidos.');
    if (!emailValido(email) || typeof senha !== 'string' || senha.length < 8 || Buffer.byteLength(senha, 'utf8') > 72) return erro(res, 400, 'Informe um e-mail válido e uma senha de pelo menos 8 caracteres e até 72 bytes.');
    const id = randomUUID();
    try {
      await pool.query('INSERT INTO usuarios (id, email, senha_hash, nome, nascimento) VALUES ($1, $2, $3, $4, $5)', [id, email, await bcrypt.hash(senha, 12), nome, nascimento]);
      await iniciarSessao(req, id);
      res.status(201).json({ email });
    } catch (e) {
      if (e.code === '23505') return erro(res, 409, 'Não foi possível criar a conta com este e-mail.');
      throw e;
    }
  });
  app.post('/api/login', limiteLogin, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const senha = req.body?.senha;
    if (!emailValido(email) || typeof senha !== 'string' || Buffer.byteLength(senha, 'utf8') > 72) return erro(res, 401, 'E-mail ou senha inválidos.');
    const resultado = await pool.query('SELECT id, email, senha_hash FROM usuarios WHERE email = $1', [email]);
    const usuario = resultado.rows[0];
    if (!usuario || !(await bcrypt.compare(senha, usuario.senha_hash))) return erro(res, 401, 'E-mail ou senha inválidos.');
    await iniciarSessao(req, usuario.id);
    res.json({ email: usuario.email });
  });
  app.get('/api/sessao', autenticado, async (req, res) => {
    const resultado = await pool.query('SELECT email FROM usuarios WHERE id = $1', [req.session.usuarioId]);
    if (!resultado.rows[0]) { req.session.destroy(() => {}); return erro(res, 401, 'Sessão encerrada.'); }
    res.json(resultado.rows[0]);
  });
  app.post('/api/logout', autenticado, (req, res, next) => req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('connect.sid'); res.status(204).end();
  }));
  app.get('/api/categorias', autenticado, async (req, res) => {
    const resultado = await pool.query('SELECT id, nome FROM categorias WHERE usuario_id = $1 ORDER BY nome', [req.session.usuarioId]);
    res.json(resultado.rows);
  });
  app.post('/api/interpretar-voz', autenticado, limiteVoz, async (req, res) => {
    const texto = typeof req.body?.texto === 'string' ? req.body.texto.trim() : '';
    if (!texto || texto.length > 500) return erro(res, 400, 'Informe uma frase de até 500 caracteres.');
    try { res.json(await interpretarVoz(texto)); }
    catch (e) {
      if (e.message === 'ambiguo' || e.message === 'resposta_invalida') return erro(res, 422, 'Não foi possível identificar com segurança um único lançamento. Confira a frase ou preencha manualmente.');
      if (e.message === 'limite') return erro(res, 429, 'O limite de uso do serviço de interpretação foi atingido. Tente novamente mais tarde.');
      return erro(res, 503, 'O serviço de interpretação está indisponível. Tente novamente ou preencha manualmente.');
    }
  });
  app.post('/api/categorias', autenticado, async (req, res) => {
    const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : '';
    if (!nome || nome.length > 40) return erro(res, 400, 'Informe uma categoria de até 40 caracteres.');
    try {
      const resultado = await pool.query('INSERT INTO categorias (id, usuario_id, nome) VALUES ($1, $2, $3) RETURNING id, nome', [randomUUID(), req.session.usuarioId, nome]);
      res.status(201).json(resultado.rows[0]);
    } catch (e) { if (e.code === '23505') return erro(res, 409, 'Esta categoria já existe.'); throw e; }
  });
  app.delete('/api/conta', autenticado, async (req, res) => {
    const usuarioId = req.session.usuarioId;
    const usuario = await pool.query('SELECT senha_hash FROM usuarios WHERE id = $1', [usuarioId]);
    if (!usuario.rows[0] || typeof req.body?.senha !== 'string' || Buffer.byteLength(req.body.senha, 'utf8') > 72 || !(await bcrypt.compare(req.body.senha, usuario.rows[0].senha_hash))) return erro(res, 401, 'Senha incorreta.');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM sessoes WHERE sess::jsonb ->> $1 = $2', ['usuarioId', usuarioId]);
      await client.query('DELETE FROM usuarios WHERE id = $1', [usuarioId]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    req.session.destroy(() => { res.clearCookie('connect.sid'); res.status(204).end(); });
  });
  app.get('/api/lancamentos', autenticado, async (req, res) => {
    const { mes, categoria } = req.query;
    if ((mes && (typeof mes !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))) || (categoria && (typeof categoria !== 'string' || categoria.length > 40))) return erro(res, 400, 'Filtro inválido.');
    let sql = 'SELECT id, tipo, descricao, centavos, data::text AS data, categoria, situacao FROM lancamentos WHERE usuario_id = $1';
    const params = [req.session.usuarioId];
    if (mes) { params.push(`${mes}-01`); sql += ` AND date_trunc('month', data) = $${params.length}::date`; }
    if (categoria) { params.push(categoria.trim()); sql += ` AND lower(categoria) = lower($${params.length})`; }
    sql += ' ORDER BY criado_em DESC, id DESC';
    const resultado = await pool.query(sql, params);
    const lancamentos = resultado.rows.map(normalizar);
    res.json({ lancamentos, resumo: calcularResumo(lancamentos) });
  });
  const inserir = (db, usuarioId, item, origem = null) => db.query(
    'INSERT INTO lancamentos (id, usuario_id, tipo, descricao, centavos, data, categoria, situacao, origem_local) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (usuario_id, origem_local) DO NOTHING RETURNING id',
    [randomUUID(), usuarioId, item.tipo, item.descricao, item.centavos, item.data, item.categoria, item.situacao, origem]);
  app.post('/api/lancamentos', autenticado, async (req, res) => {
    let item;
    try { item = validar(req.body); } catch (e) { return erro(res, 400, e.message); }
    if (item.categoria) {
      const categoria = await pool.query('SELECT id FROM categorias WHERE usuario_id = $1 AND nome = $2', [req.session.usuarioId, item.categoria]);
      if (!categoria.rowCount) return erro(res, 400, 'Selecione uma categoria cadastrada nas configurações.');
    }
    const resultado = await inserir(pool, req.session.usuarioId, item);
    res.status(201).json({ id: resultado.rows[0].id, ...item });
  });
  app.delete('/api/lancamentos', autenticado, async (req, res) => {
    await pool.query('DELETE FROM lancamentos WHERE usuario_id = $1', [req.session.usuarioId]);
    res.status(204).end();
  });
  app.post('/api/importacao', autenticado, async (req, res) => {
    if (!Array.isArray(req.body?.lancamentos) || req.body.lancamentos.length > 1000) return erro(res, 400, 'Informe até 1000 lançamentos para importar.');
    let itens;
    try {
      itens = req.body.lancamentos.map((item) => {
        if (!item || typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 256 || !Number.isSafeInteger(item.centavos)) throw new Error('Existem dados locais inválidos.');
        const origem = createHash('sha256').update(item.id).digest('hex');
        return { origem, dados: validar({ ...item, valor: `${Math.floor(item.centavos / 100)}.${String(item.centavos % 100).padStart(2, '0')}` }) };
      });
    } catch (e) { return erro(res, 400, e.message); }
    const client = await pool.connect();
    let importados = 0;
    try {
      await client.query('BEGIN');
      for (const item of itens) importados += (await inserir(client, req.session.usuarioId, item.dados, item.origem)).rowCount;
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    res.json({ importados, ignorados: itens.length - importados });
  });
  app.use('/api', (req, res) => erro(res, 404, 'Recurso não encontrado.'));
  app.use(express.static(path.join(__dirname, '..', 'incremento'), { extensions: ['html'] }));
  app.use((err, req, res, next) => {
    console.error('Falha ao processar requisição.');
    if (res.headersSent) return next(err);
    erro(res, err.status === 400 || err.status === 413 ? err.status : 500, err.status === 413 ? 'Dados excedem o limite permitido.' : 'Não foi possível concluir a operação.');
  });
  return app;
}
module.exports = { criarApp, validar };
