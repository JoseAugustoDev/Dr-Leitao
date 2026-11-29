ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nome VARCHAR(100);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS nascimento DATE;
CREATE TABLE IF NOT EXISTS categorias (
  id UUID PRIMARY KEY,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome VARCHAR(40) NOT NULL,
  UNIQUE (usuario_id, nome)
);
INSERT INTO categorias (id, usuario_id, nome)
SELECT gen_random_uuid(), usuario_id, categoria FROM lancamentos
WHERE categoria <> '' GROUP BY usuario_id, categoria
ON CONFLICT (usuario_id, nome) DO NOTHING;
