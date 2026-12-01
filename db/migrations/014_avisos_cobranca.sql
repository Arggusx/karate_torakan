-- =============================================================================
-- 014 — Avisos de mensalidade (piloto), conta de teste e Web Push.
--
-- O que entra:
--  - users.conta_teste: conta usada só para testar. Fica FORA dos totais do
--    financeiro (painel e /api/financeiro/overview), mas continua recebendo
--    mensalidade e aceitando baixa, para o teste ser de verdade.
--  - users.avisos_piloto: quem está no piloto dos avisos. Com AVISOS_MODO=piloto
--    só essas contas recebem alguma coisa (e-mail, push, WhatsApp, aviso no
--    portal). O admin liga e desliga pelo painel financeiro, sem deploy.
--  - users.aceita_email_lembretes: o titular pode desligar os lembretes por
--    e-mail (Minha conta ou link no próprio e-mail).
--  - avisos_cobranca: um registro por aviso enviado (mensalidade × tipo × canal
--    × destinatário). A chave única impede enviar o mesmo aviso duas vezes.
--  - push_inscricoes: aparelhos que ativaram as notificações do navegador.
--
-- A tabela antiga `notificacoes` (criada à mão, vazia, sem uso no código) fica
-- como está.
--
-- Aditiva e idempotente.
-- =============================================================================

BEGIN;

ALTER TABLE users ADD COLUMN IF NOT EXISTS conta_teste BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avisos_piloto BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS aceita_email_lembretes BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS avisos_cobranca (
  id               BIGSERIAL PRIMARY KEY,
  mensalidade_id   INTEGER NOT NULL REFERENCES mensalidades(id) ON DELETE CASCADE,
  tipo             VARCHAR(20) NOT NULL
                   CHECK (tipo IN ('d_menos_3', 'vencimento', 'd_mais_3', 'd_mais_10')),
  canal            VARCHAR(10) NOT NULL CHECK (canal IN ('email', 'push', 'whatsapp')),
  destinatario_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status           VARCHAR(10) NOT NULL DEFAULT 'enviando'
                   CHECK (status IN ('enviando', 'enviado', 'simulado', 'falhou', 'pulado')),
  tentativas       SMALLINT NOT NULL DEFAULT 1,
  provedor_msg_id  VARCHAR(255),
  erro             TEXT,
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (mensalidade_id, tipo, canal, destinatario_id)
);

CREATE INDEX IF NOT EXISTS avisos_cobranca_criado_em_idx ON avisos_cobranca (criado_em DESC);

CREATE TABLE IF NOT EXISTS push_inscricoes (
  id         BIGSERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_inscricoes_user_idx ON push_inscricoes (user_id);

COMMIT;
