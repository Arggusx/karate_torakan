-- =============================================================================
-- 016 — Comunicados: notificações enviadas à mão por admin e professor.
--
-- O que entra:
--  - comunicados: a mensagem como foi escrita (com {nome} etc. ainda no texto),
--    quem mandou e qual modelo usou.
--  - comunicados_destinatarios: uma linha por aluno, com o texto já montado
--    para ele, o resultado de cada canal (e-mail, push, WhatsApp) e quando ele
--    leu o popup no portal (lido_em NULL = o popup ainda aparece).
--
-- Os avisos automáticos de mensalidade continuam em avisos_cobranca.
--
-- Aditiva e idempotente.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS comunicados (
  id         BIGSERIAL PRIMARY KEY,
  autor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  modelo     VARCHAR(20) NOT NULL DEFAULT 'geral' CHECK (modelo IN ('geral', 'mensalidade')),
  titulo     VARCHAR(120) NOT NULL,
  corpo      TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS comunicados_criado_em_idx ON comunicados (criado_em DESC);

CREATE TABLE IF NOT EXISTS comunicados_destinatarios (
  id               BIGSERIAL PRIMARY KEY,
  comunicado_id    BIGINT NOT NULL REFERENCES comunicados(id) ON DELETE CASCADE,
  aluno_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  titulo           VARCHAR(160) NOT NULL,
  corpo            TEXT NOT NULL,
  email_status     VARCHAR(80),
  push_status      VARCHAR(80),
  whatsapp_status  VARCHAR(80),
  lido_em          TIMESTAMPTZ,
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (comunicado_id, aluno_id)
);

-- O portal do aluno procura os não lidos dele a cada visita.
CREATE INDEX IF NOT EXISTS comunicados_destinatarios_nao_lidos_idx
  ON comunicados_destinatarios (aluno_id)
  WHERE lido_em IS NULL;

COMMIT;
