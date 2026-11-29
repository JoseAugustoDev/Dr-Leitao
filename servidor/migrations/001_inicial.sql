CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY,
  email VARCHAR(254) UNIQUE NOT NULL,
  senha_hash TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lancamentos (
  id UUID PRIMARY KEY,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo VARCHAR(7) NOT NULL CHECK (tipo IN ('receita', 'despesa')),
  descricao VARCHAR(80) NOT NULL,
  centavos BIGINT NOT NULL CHECK (centavos > 0 AND centavos <= 100000000000),
  data DATE NOT NULL,
  categoria VARCHAR(40) NOT NULL DEFAULT '',
  situacao VARCHAR(8),
  origem_local VARCHAR(128),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT situacao_valida CHECK ((tipo = 'receita' AND situacao IS NULL) OR (tipo = 'despesa' AND situacao IN ('paga', 'pendente'))),
  UNIQUE (usuario_id, origem_local)
);
CREATE INDEX IF NOT EXISTS lancamentos_usuario_data ON lancamentos (usuario_id, data);

CREATE TABLE IF NOT EXISTS sessoes (
  sid VARCHAR NOT NULL PRIMARY KEY,
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_expire_idx ON sessoes (expire);
