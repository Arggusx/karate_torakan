-- 014 — Pedidos de semana grátis feitos pelo site (/comecar).
--
-- Quem quer experimentar preenche o pedido; a equipe vê a lista no portal,
-- confirma o dia e, depois da semana, matricula aproveitando os dados.
--
-- Para menores, quem preenche é o responsável (nome e telefone obrigatórios).
-- Pedidos que não viram matrícula são apagados 180 dias depois de criados
-- (limpeza feita pelo próprio servidor a cada pedido novo).

CREATE TABLE IF NOT EXISTS pedidos_semana_gratis (
  id                     SERIAL PRIMARY KEY,
  nome                   VARCHAR(120) NOT NULL,
  data_nascimento        DATE NOT NULL,
  telefone               VARCHAR(20) NOT NULL,
  email                  VARCHAR(160),
  responsavel_nome       VARCHAR(120),
  responsavel_parentesco VARCHAR(40),
  turma_id               INTEGER REFERENCES turmas(id) ON DELETE SET NULL,
  dia_preferido          DATE,
  observacao             VARCHAR(500),
  status                 VARCHAR(12) NOT NULL DEFAULT 'novo'
                           CHECK (status IN ('novo', 'agendado', 'veio', 'matriculado', 'desistiu')),
  aceite_em              TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip_hash                VARCHAR(32),
  criado_em              TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pedidos_semana_gratis_status_idx
  ON pedidos_semana_gratis (status, criado_em DESC);
CREATE INDEX IF NOT EXISTS pedidos_semana_gratis_ip_idx
  ON pedidos_semana_gratis (ip_hash, criado_em);
