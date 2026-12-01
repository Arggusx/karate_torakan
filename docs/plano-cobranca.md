# Plano: avisos de cobrança, multa/juros e desconto de pontualidade

> **Status em 01/12/2026: o piloto dos avisos está implementado** (ver §P
> logo abaixo). Multa, juros e desconto continuam **desligados**, à espera do
> advogado: as seções 1, 3 e 4 seguem como plano.

---

## P. Piloto implementado (01/12/2026)

Decisões do dono do projeto: piloto só com ele por 1–2 meses, usando uma
**conta de aluno de teste** com baixa manual; depois, alunos já matriculados,
um a um. Sem multa, juros ou desconto. Canais: e-mail, aviso no portal, push
do navegador e o botão "Avisar no WhatsApp"; o WhatsApp automático fica
pronto, mas desligado.

### Quem recebe: `AVISOS_MODO` + `users.avisos_piloto`
- `AVISOS_MODO` (env): `desligado` (padrão, também quando falta), `piloto` ou
  `todos`. Vale para todos os canais, inclusive o aviso no portal e o alerta
  D+10 para a equipe.
- No modo `piloto`, só recebe quem tem `users.avisos_piloto = true`. O admin
  marca e desmarca no painel financeiro → "Mensalidades" do aluno → "Avisos e
  testes (só admin)". **Por que coluna e não lista no env:** mudar env na
  Vercel só vale depois de um redeploy, e o piloto vai crescer aluno a aluno.
  A env fica como chave geral (`desligado` corta tudo).
- Professor e admin só recebem o alerta D+10 se também estiverem no piloto. O
  admin não tem a caixa na tela (ela fica na lista de alunos); para marcar a
  própria conta: `UPDATE users SET avisos_piloto = true WHERE usuario = '<seu usuário>';`

### Conta de teste: `users.conta_teste`
- Continua recebendo mensalidade (cron do dia 1º) e aceitando baixa manual,
  mas fica **fora dos totais** em `/api/financeiro/overview` e no painel
  (contadores "com pendência" e "em aberto", filtro de atraso). Aparece na
  lista com a etiqueta "Teste · fora dos totais", para a equipe poder dar
  baixa nela.
- Marcada pelo admin na mesma caixa "Avisos e testes".

### O que foi feito (arquivos)
| Peça | Onde |
|---|---|
| Migração | `db/migrations/014_avisos_cobranca.sql`: `conta_teste`, `avisos_piloto`, `aceita_email_lembretes`, tabelas `avisos_cobranca` e `push_inscricoes` |
| Regras e envio | `src/server/avisos/{config,canais,cobranca}.ts` |
| Textos (todos os canais) | `src/lib/avisos/textos.ts` (sem multa/juros) |
| Datas no fuso de Alagoas | `src/lib/datas.ts` |
| Cron diário 9h | `src/app/api/crons/payment-reminders/route.ts` + `vercel.json` (`0 12 * * *`) |
| Aviso no portal | `GET /api/conta/mensalidade` + `src/components/portal/AvisoMensalidade.tsx` (com "Pagar agora" no mês certo) |
| Minha conta | `src/components/portal/AvisosConta.tsx`: lembretes por e-mail e "Ligar notificações"; `GET/PATCH /api/conta/avisos`, `POST/DELETE /api/conta/push`, `public/sw.js` |
| Descadastro por link | `GET/POST /api/avisos/descadastrar` (HMAC com SESSION_SECRET; o GET só mostra um botão) |
| Painel financeiro | `FinanceiroPanel.tsx`: situação "Atrasado há N dias", filtro "Só em atraso", "Avisar no WhatsApp" (wa.me, só com aceite e, no piloto, só para quem está nele), etiquetas e caixas do admin; `PATCH /api/academia/usuarios/:id/avisos` |
| WhatsApp automático (fase 3) | `enviarWhatsapp` em `canais.ts`, desligado por `WHATSAPP_ATIVO`; passo a passo em `docs/whatsapp-cloud-api.md` |
| Auditoria | ações `conta.avisos` e `usuario.avisos` |

### Regras do cron
- Janelas: `d_menos_3` (faltam 1–3 dias), `vencimento` (dia 0–2), `d_mais_3`
  (3–9), `d_mais_10` (10+; também alerta o professor da turma e o admin).
  Janela em vez de dia exato: um dia sem cron não faz o aviso sumir.
- Um aviso por aluno por dia, disparado pela mensalidade **mais recente** em
  aberto (cada mês tem a sua sequência), citando o total em aberto.
- Trava: `INSERT … ON CONFLICT` em `avisos_cobranca` antes de enviar; falha
  pode ser tentada de novo até 3 vezes. O status da mensalidade é conferido de
  novo logo antes de cada envio: **paga = para**.
- Menor de idade: e-mail para `responsavel_email` (ou o da conta), saudação
  com o nome do responsável, WhatsApp para `responsavel_telefone`.
- Sem `RESEND_API_KEY` (dev, preview) o e-mail é **simulado** (vai para o log
  e fica `simulado` na tabela). `?simular=1` lista o que seria enviado sem
  gravar nada; `?hoje=AAAA-MM-DD` finge a data.

### Testado
- Checagem de tipos (`tsc --noEmit`) e `next build`: ok.
- Regras puras (janelas, fuso, textos, wa.me): 5 casos ok.
- No banco de desenvolvimento (Neon `br-shiny-mountain-acint45t`): migração
  014 aplicada; consulta do cron e do painel; trava contra repetição
  (reserva, bloqueio, nova tentativa depois de falha, limite de 3).
- **Não testado ainda:** o app rodando contra o banco de desenvolvimento
  (tela, push real, envio pelo Resend), porque a conexão local ao banco foi
  bloqueada pela política de permissões desta sessão.

### O que configurar (produção)
1. Rodar `db/migrations/014_avisos_cobranca.sql` no banco de produção.
2. Vercel → Environment Variables (Production):
   `AVISOS_MODO=piloto`, `AVISOS_EMAIL_FROM="Torakan Dojo <avisos@torakandojo.com>"`,
   `AVISOS_EMAIL_REPLY_TO=<e-mail de contato>`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY` (Sensitive), `VAPID_SUBJECT=mailto:avisos@torakandojo.com`.
   As chaves VAPID: `npx web-push generate-vapid-keys`. `RESEND_API_KEY` já
   existe.
3. Redeploy. No painel financeiro (admin), na conta de aluno de teste:
   marcar "No piloto" e "Conta de teste". Na conta de teste, em Minha conta:
   e-mail e "Ligar notificações".
4. Testar sem esperar: `POST /api/crons/payment-reminders?simular=1&hoje=AAAA-MM-DD`
   com `Authorization: Bearer <CRON_SECRET>`.

---

Data do plano: 26/11/2026 · Base: `main` em `1e87c43`.

---

## 0. O que o código faz hoje (e o que muda de filosofia)

| Peça | Onde | Comportamento atual |
|---|---|---|
| Valor | `src/server/pagamentos.ts` → `VALOR_MENSALIDADE_CENTAVOS` | Lê `process.env.VALOR_MENSALIDADE_CENTAVOS`, **padrão 5000** (R$ 50) se a variável faltar. |
| Vencimento | `vencimentoDaCompetencia()` | Sempre dia 10 da competência, sem ajuste para fim de semana ou feriado. |
| Geração | `src/app/api/crons/generate-monthly-dues/route.ts` + `vercel.json` (`0 6 1 * *` = 03h BRT do dia 1º) | Chama `garantirCobrancaDoMes()` para cada aluno ativo. Marca `financial_status` como `pendente` ou `ativo`, e **nunca** como `atrasado` (está no comentário: "pagamento voluntário"). |
| PIX | `src/app/api/payments/mercadopago/create/route.ts` | Só paga a competência **do mês corrente**: o `CheckoutModal` manda só `{ usuario }`. Reaproveita o QR se ainda não venceu (30 min), **sem conferir o valor**. `idempotencyKey = cobranca-{id}-{competencia}`. |
| Cartão | `src/app/api/payments/stripe/checkout/route.ts` | Checkout avulso com `unit_amount = cobranca.valor_centavos`. Também só cobra o mês corrente. |
| Baixa manual | `src/app/api/payments/[id]/baixa/route.ts` → `darBaixaManual()` | Marca como paga com `pago_em = agora` (data do lançamento, não do recebimento). |
| Webhooks | `src/app/api/webhooks/mercadopago/route.ts`, `.../stripe/route.ts` | Aprovam a cobrança e **sempre** põem o aluno como `ativo`, mesmo que ele tenha outros meses em aberto (bug que já existe). Não gravam o valor efetivamente pago. |
| Vitrine | `src/app/planos/page.tsx` | Importa `VALOR_MENSALIDADE_CENTAVOS` do servidor. Diz: "Sem fidelidade… não há multa nem carência" (sobre cancelamento). |
| Termos | `src/app/termos/page.tsx` §"Mensalidades e pagamentos" | Remete para Planos e para o "contrato de matrícula". |

**Discrepâncias com o que foi descrito na tarefa (conferir antes de implementar):**

1. **`src/lib/precos.ts` não existe na `main`.** Ele só está na branch local
   `feat/enxugar-site` (commit `3bc4739`, ainda não mesclada). Na `main`, a
   landing usa `const MENSALIDADE = "R$ 70"` em `src/app/page.tsx:84` e a página
   de planos lê a variável de ambiente.
2. **As colunas `users.telefone`, `users.aceita_whatsapp` e
   `users.whatsapp_optin_em` não aparecem em nenhuma migração nem no código, em
   nenhuma branch.** Podem existir só no banco (criadas à mão). Como o `.env`
   local aponta para o banco de **produção**, não conferi. A migração deste
   plano usa `ADD COLUMN IF NOT EXISTS`, então funciona nos dois casos.
3. O formulário `CadastroAlunoPanel.tsx` tem o campo **"Telefone do
   responsável"** (`name="contato"`), mas nenhuma rota de API lê esse campo: o
   valor é **descartado**. Ou seja, hoje não existe telefone de responsável.

**Mudança de filosofia:** o sistema foi escrito em torno de "pagamento
voluntário, ninguém fica atrasado". Multa, juros e status `atrasado` mudam
isso. Também precisam mudar o contrato de matrícula e a página de planos, e os
alunos atuais precisam ser avisados antes de as regras valerem para eles (ver
`COBRANCA_REGRAS_DESDE` no §6).

---

## 1. Parâmetros num lugar só (decisões em aberto)

Nada de valor escrito no código. Todos os parâmetros vêm do ambiente e são
lidos por **um único arquivo**:

**Novo:** `src/server/cobranca/parametros.ts` (`import "server-only"`)

```ts
export interface ParametrosCobranca {
  multaBp: number | null;          // pontos-base: 200 = 2,00 %
  jurosBpAoMes: number | null;     // 100 = 1 %/mês, pró-rata por dia
  carenciaDias: number;            // dias após o vencimento sem encargos
  descontoCentavos: number | null; // desconto fixo no mês seguinte
  descontoBp: number | null;       // OU desconto percentual (só um dos dois)
  regrasDesde: string | null;      // "YYYY-MM-01": competências a partir daqui
  vencimentoDiaUtil: boolean;      // empurra o dia 10 de sáb/dom para segunda
}
export function parametrosCobranca(): ParametrosCobranca;
```

- Variável ausente = **regra desligada** (valor `null`). Assim dá para publicar
  o código antes de o advogado responder, sem mudar nada para ninguém.
- Validação na leitura: multa limitada a 200 bp (2 %, teto citado do CDC);
  inteiros não negativos; se `descontoCentavos` e `descontoBp` vierem juntos,
  erro.
- O mesmo objeto (sem nada secreto) vai para as telas: página de planos,
  termos, banner do portal e textos dos avisos. Um número que aparece em
  qualquer lugar sai sempre daqui.

**Novo:** `src/lib/cobranca/calculo.ts`, com funções **puras** (sem banco, sem
`process.env`), testáveis:

```ts
diasDeAtraso(vencimento: string, dataPagamento: string): number
calcularEncargos(baseCentavos, diasAtraso, p): { multa, juros, total }
calcularDesconto(baseCentavos, p): number
valorDevido(cobranca, hojeBRT, p): { base, multa, juros, total, diasAtraso }
```

- Tudo em **centavos inteiros**. Multa = `round(base × multaBp / 10000)`.
  Juros = `round(base × jurosBpAoMes × dias / (10000 × 30))`, juros simples
  pró-rata. Exemplo com R$ 70 a 2 % + 1 %/mês: multa R$ 1,40; juros ≈ 2,33
  centavos por dia (R$ 0,23 em 10 dias; R$ 0,70 em 30 dias).
- Os encargos só começam se `diasAtraso > carenciaDias` e a competência for de
  `regrasDesde` em diante.

**Novo:** `src/lib/datas.ts` → `hojeEmBrasilia(): "YYYY-MM-DD"` via
`Intl.DateTimeFormat("en-CA", { timeZone: "America/Maceio" })`. Hoje
`competenciaDoMes()` usa UTC: das 21h às 24h BRT do último dia do mês, ele já
devolve o mês seguinte. O cálculo de atraso precisa da data local.

---

## 2. Banco: migração de encargos (número a definir)

> O número 011 foi usado pelo contato do responsável e o piloto ficou com a
> 014 (que já criou `avisos_cobranca` e `push_inscricoes`). Os campos de
> multa, juros e desconto entram numa migração futura, quando o advogado responder.

Aditiva e idempotente, no mesmo estilo das anteriores. **Aplicar primeiro num
branch do Neon** (ver §9) e só depois em produção, junto com você.

```sql
-- users: contato e consentimentos
ALTER TABLE users ADD COLUMN IF NOT EXISTS telefone VARCHAR(20);          -- E.164: +5582...
ALTER TABLE users ADD COLUMN IF NOT EXISTS aceita_whatsapp BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS whatsapp_optin_em TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS aceita_email_lembretes BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_lembretes_optout_em TIMESTAMPTZ;

-- mensalidades: desconto e encargos
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS valor_original_centavos INTEGER; -- antes do desconto
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS desconto_centavos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS desconto_origem_id INTEGER REFERENCES mensalidades(id);
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS multa_centavos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS juros_centavos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS valor_pago_centavos INTEGER;
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS encargos_dispensados BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS recebido_em DATE;          -- data real do pagamento (BRT)
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS cobrado_valor_centavos INTEGER; -- valor do PIX/checkout aberto
ALTER TABLE mensalidades ADD COLUMN IF NOT EXISTS cobrado_no_dia DATE;          -- dia do cálculo desse valor

-- trilha: dispensa de encargos entra como lançamento
ALTER TABLE mensalidade_lancamentos DROP CONSTRAINT IF EXISTS mensalidade_lancamentos_acao_check;
ALTER TABLE mensalidade_lancamentos ADD CONSTRAINT mensalidade_lancamentos_acao_check
  CHECK (acao IN ('baixa', 'estorno', 'dispensa_encargos'));

-- registro de avisos enviados (um por cobrança × tipo × canal × destinatário)
CREATE TABLE IF NOT EXISTS avisos_cobranca (
  id              BIGSERIAL PRIMARY KEY,
  mensalidade_id  INTEGER NOT NULL REFERENCES mensalidades(id) ON DELETE CASCADE,
  tipo            VARCHAR(20) NOT NULL CHECK (tipo IN ('d_menos_3','vencimento','d_mais_3','d_mais_10')),
  canal           VARCHAR(10) NOT NULL CHECK (canal IN ('email','push','whatsapp')),
  destinatario_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- aluno ou professor
  status          VARCHAR(10) NOT NULL DEFAULT 'enviando'
                  CHECK (status IN ('enviando','enviado','falhou','pulado')),
  tentativas      SMALLINT NOT NULL DEFAULT 1,
  valor_informado_centavos INTEGER,   -- o que o texto disse, para auditoria
  provedor_msg_id VARCHAR(255),
  erro            TEXT,
  criado_em       TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  atualizado_em   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (mensalidade_id, tipo, canal, destinatario_id)
);
CREATE INDEX IF NOT EXISTS avisos_cobranca_status_idx ON avisos_cobranca (status);

-- fase 2 (Web Push), já criada para não precisar de outra migração
CREATE TABLE IF NOT EXISTS push_inscricoes (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  criado_em   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
```

Também ampliar `mensalidades_payment_method_check` se for preciso (não é: os
métodos não mudam). Documentar as colunas novas em `db/README.md`.

`valor_centavos` continua sendo **o valor-base devido** (já com o desconto). Os
encargos nunca são somados nele: são calculados na hora e só gravados em
`multa_centavos` / `juros_centavos` / `valor_pago_centavos` quando o pagamento
é confirmado.

---

## 3. Cálculo na hora do pagamento (multa + juros)

### 3.1 `src/server/pagamentos.ts`
- `valorDevidoHoje(cobranca)`: junta `parametrosCobranca()` + `hojeEmBrasilia()`
  + `valorDevido()` de §1.
- `buscarCobrancaEmAbertoMaisAntiga(alunoId)`: o portal passa a pagar **a mais
  antiga em aberto**, e não só a do mês corrente. Hoje quem atrasou novembro e
  abre o checkout em dezembro só consegue pagar dezembro.
- `registrarPixNaCobranca` / `registrarCheckoutStripe` passam a gravar
  `cobrado_valor_centavos` e `cobrado_no_dia`.
- `aplicarStatusDoProvedor(id, status, provedorStatus, valorPagoCentavos?)`:
  na aprovação, grava `valor_pago_centavos`, `recebido_em = hojeEmBrasilia()`
  e quebra a diferença `valor_pago − valor_centavos` em multa e juros
  (recalculando para a data). Se o valor pago for **menor** que o esperado
  (caso raro na virada do dia), aprova mesmo assim, registra a diferença em
  `observacao` e deixa visível para o professor. Nunca reabre a cobrança.
- **Novo** `recalcularStatusFinanceiro(alunoId)`: o único lugar que decide
  `ativo` / `pendente` / `atrasado`. `atrasado` = existe cobrança em aberto com
  `diasAtraso > carenciaDias`. Substitui a lógica repetida no cron, na baixa e
  nos dois webhooks, e corrige o bug de o webhook marcar `ativo` com outros
  meses ainda em aberto.

### 3.2 PIX: `src/app/api/payments/mercadopago/create/route.ts`
- Corpo aceita `cobranca_id` (o portal manda); sem ele, usa a mais antiga em
  aberto.
- `transaction_amount = valorDevidoHoje(cobranca).total / 100`.
- **Reaproveitar o QR só se** ainda não venceu **e**
  `cobrado_valor_centavos === total` **e** `cobrado_no_dia === hoje`. Se não,
  gera outro.
- `date_of_expiration = min(agora + 30 min, 23:59:59 de hoje em BRT)`, para um
  QR nunca atravessar a virada do dia com o valor velho. (Se faltar menos de
  ~5 min para a meia-noite, usar 30 min e aceitar a pequena diferença de
  §3.1.)
- **`idempotencyKey` precisa mudar** para
  `cobranca-{id}-{total}-{hojeBRT}`. Com a chave de hoje, o Mercado Pago
  devolveria o pagamento antigo com o valor antigo.
- A resposta passa a trazer `{ base, multa, juros, total, dias_atraso }` para o
  modal mostrar a composição.

### 3.3 Cartão: `src/app/api/payments/stripe/checkout/route.ts`
- O mesmo `cobranca_id` e `unit_amount = total`.
- `expires_at` = fim do dia em BRT (a Stripe exige entre 30 min e 24 h; usar
  `max(30 min, até 23:59)`).
- `metadata`: `valor_base`, `multa`, `juros`, `dia_calculo`.
- Linha do produto: "Mensalidade 2026-11 + multa e juros (5 dias)".

### 3.4 Webhooks
- `src/app/api/webhooks/mercadopago/route.ts`: passa
  `pagamento.transaction_amount` (convertido para centavos com
  `Math.round(x * 100)`) para `aplicarStatusDoProvedor`; troca
  `definirStatusFinanceiro(..., "ativo")` por `recalcularStatusFinanceiro`.
- `src/app/api/webhooks/stripe/route.ts`: o mesmo, com `sessao.amount_total`.

### 3.5 Portal do aluno: `src/components/portal/CheckoutModal.tsx`
- Novas props `cobrancaId`, `competencia` e `valorDevido` (vindas do banner,
  §5.1). Mostra "Mensalidade R$ 70,00 · Multa R$ 1,40 · Juros (5 dias)
  R$ 0,12 · **Total R$ 71,52**".
- Hoje o mínimo do cartão (`MINIMO_CARTAO_CENTAVOS`) é checado contra
  `valorCentavos`; passa a usar o total.

### 3.6 Baixa manual: `src/app/api/payments/[id]/baixa/route.ts` + `FinanceiroPanel.tsx`
- **Novo** `GET /api/payments/[id]/baixa?recebido_em=YYYY-MM-DD`: devolve a
  composição calculada no servidor para essa data. O modal de baixa
  (`FinanceiroPanel.tsx` ~linha 481) mostra base, multa, juros e total.
- O formulário ganha:
  - **"Recebido em"** (data, padrão hoje, sem data futura). Hoje `pago_em` é a
    hora do lançamento: se o professor recebeu no dia 9 e lançou no dia 12, o
    aluno pagaria multa sem dever e perderia o desconto. Essa data vale para os
    encargos **e** para o desconto (§4).
  - Caixa **"Dispensar multa e juros"** e motivo opcional.
- O POST recalcula tudo no servidor (nunca confia em valor vindo do cliente).
  Grava `multa_centavos` / `juros_centavos` (ou zero se dispensou),
  `encargos_dispensados`, `valor_pago_centavos`, `recebido_em`. Uma dispensa
  gera um lançamento `dispensa_encargos` com autor e motivo.
- `estornarBaixa()` também zera esses campos.

---

## 4. Desconto de pontualidade (mês M em dia → desconto em M+1)

- **Onde:** dentro de `garantirCobrancaDoMes()` em `src/server/pagamentos.ts`.
  Assim qualquer caminho que cria a cobrança (cron do dia 1º, checkout,
  `students/[usuario]/payments`) aplica a mesma regra.
- **Regra:** ao criar a competência M+1, busca a cobrança M do mesmo aluno. Se
  ela estiver paga e `recebido_em <= vencimento(M)`, então
  `valor_original_centavos = base`, `desconto_centavos = calcularDesconto(base)`,
  `valor_centavos = base − desconto`, `desconto_origem_id = M.id`.
- Linhas antigas sem `recebido_em`: usar `pago_em` convertido para a data em
  BRT.
- **Casos de borda (decisões em §6):** primeira mensalidade de aluno novo (sem
  M anterior), M estornada depois de M+1 ter sido gerada (proposta:
  recalcular M+1 se ainda estiver em aberto; se já foi paga, manter), alunos
  com bolsa ou valor diferente.
- O cron `generate-monthly-dues` não muda de lógica, só o comentário (deixa de
  dizer "ninguém é marcado como atrasado") e passa a chamar
  `recalcularStatusFinanceiro`.

---

## 5. Canais: fase 1

### 5.1 Banner no portal do aluno
- **Novo endpoint** `GET /api/conta/mensalidade`
  (`src/app/api/conta/mensalidade/route.ts`). O id do aluno vem da sessão,
  nunca do corpo. Devolve a cobrança em aberto mais antiga com
  `valorDevidoHoje`, a quantidade de meses em aberto, o desconto aplicado no
  mês e o desconto que ele ganha pagando em dia.
- **Novo componente** `src/components/portal/AvisoMensalidade.tsx`, inserido
  em `src/app/portal/aluno/page.tsx` logo antes de `<PerfilFaixa>`:
  - faltando 5 dias ou menos: "Mensalidade de novembro vence dia 10 · Pague até
    lá e ganhe R$ X em dezembro · **Pagar agora**"
  - no vencimento: "Vence hoje"
  - atrasada: "Em atraso há N dias · Total hoje R$ 71,52 (multa + juros) ·
    **Pagar agora**" (tom `bad` do `Badge`)
  - "Pagar agora" abre o `CheckoutModal` já com `cobrancaId`.
- O card "Mensalidade" (`aluno/page.tsx` ~linha 205) troca o texto fixo "Valor
  único · vence dia 10" pela situação real.

### 5.2 Lista de atrasados para professor e admin
- `listarSituacaoFinanceira()` ganha `dias_atraso_max` e
  `total_devido_hoje_centavos` (base + encargos calculados).
- `src/components/portal/FinanceiroPanel.tsx`: filtro **"Em atraso"**, ordenado
  por dias de atraso, com colunas "Dias", "Devido hoje" e o botão do WhatsApp
  (§5.4).
- `src/app/portal/professor/page.tsx` e `admin/page.tsx`: contador "N alunos em
  atraso" no topo, levando ao filtro.

### 5.3 E-mail via Resend (`avisos@torakandojo.com`)
- Dependência `resend`. **Novos:** `src/server/avisos/email.ts` (envio) e
  `src/server/avisos/textos.ts` (assunto e corpo de cada tipo, um único texto
  para e-mail, WhatsApp e push).
- Envs: `RESEND_API_KEY`, `AVISOS_EMAIL_FROM="Torakan <avisos@torakandojo.com>"`,
  `AVISOS_EMAIL_REPLY_TO` (o e-mail de contato do dojo) e
  `AVISOS_EMAIL_SOMENTE_PARA` (lista de permissão: em Preview e em dev, só
  manda para esses endereços).
- Pula e-mails que não entregam: os de placeholder `@shotokan.local` e os de
  TLD reservado (reaproveitar `TLDS_NAO_ROTEAVEIS` da rota do Mercado Pago,
  levando para `src/lib/email.ts`). Nesse caso o aviso fica registrado como
  `pulado`.
- Descadastro: cabeçalhos `List-Unsubscribe` e `List-Unsubscribe-Post` com
  link assinado (HMAC com o segredo de sessão que já existe) para
  `src/app/api/avisos/descadastrar/route.ts`. Ele põe
  `aceita_email_lembretes = false`, sem login.
- **Registros DNS que você precisa criar** (os valores exatos aparecem no
  painel do Resend ao adicionar o domínio; abaixo está o formato típico, na
  região padrão):

  | Tipo | Nome | Valor | Para quê |
  |---|---|---|---|
  | TXT | `resend._domainkey` | `p=MIGf…` (chave DKIM gerada pelo Resend) | DKIM: assina os e-mails |
  | MX | `send` | `feedback-smtp.us-east-1.amazonses.com` (prioridade 10) | Retorno de bounces |
  | TXT | `send` | `v=spf1 include:amazonses.com ~all` | SPF do subdomínio de envio |
  | TXT | `_dmarc` | `v=DMARC1; p=none; rua=mailto:<seu e-mail de contato>` | DMARC (começar em `p=none`, subir para `quarantine` depois) |

  Criar no painel onde o DNS de `torakandojo.com` é gerenciado (Vercel ou
  registrador). Se já existir um TXT de SPF na raiz, **não** criar outro na
  raiz: o do Resend fica no subdomínio `send`. Depois de verificar, mandar um
  e-mail de teste e ver se o Gmail mostra "assinado por torakandojo.com".

### 5.4 Botão "Avisar no WhatsApp" (o professor manda do celular dele)
- No `FinanceiroPanel` (lista de atrasados e detalhe do aluno). Abre
  `https://wa.me/<telefone só com dígitos>?text=<encodeURIComponent(texto)>` em
  nova aba. O texto vem de `textos.ts` com o nome, a competência e o valor de
  hoje.
- **Só fica ativo se** o aluno tem `telefone` **e** `aceita_whatsapp = true`.
  Se não, aparece desabilitado com a dica "sem telefone" ou "sem autorização
  para WhatsApp".
- Nenhuma chamada a serviço externo: o navegador do professor abre o WhatsApp.
  Clicar registra um lançamento leve (opcional) para o professor ver "avisado
  por WhatsApp em 12/11".

### 5.5 Minha conta: opt-in e opt-out
- `src/components/portal/MinhaConta.tsx`: nova seção **"Avisos de
  mensalidade"**:
  - Telefone (máscara BR, salvo em E.164).
  - Interruptor "Aceito receber avisos de mensalidade pelo WhatsApp", com o
    texto do consentimento. Ligar grava `whatsapp_optin_em = now()`; desligar
    põe `aceita_whatsapp = false` e mantém a data, para histórico.
  - Interruptor "Receber lembretes de mensalidade por e-mail" (padrão ligado).
- `src/app/api/conta/route.ts` (PATCH) e `src/server/usuarios.ts`
  (`lerConta`): novos campos com validação do telefone.
- `CadastroAlunoPanel.tsx`: o campo "Telefone do responsável" passa a ser
  salvo em `users.telefone`. **Não** marca o opt-in: quem consente é o próprio
  titular ou responsável, em Minha conta. (Ver a questão dos menores em §6.)

---

## 6. Cron diário de avisos

**Novo:** `src/app/api/crons/payment-reminders/route.ts`, protegido por
`CRON_SECRET` como o cron mensal (GET para a Vercel, POST manual).
`vercel.json`:

```json
{ "path": "/api/crons/payment-reminders", "schedule": "0 12 * * *" }
```

`0 12 * * *` UTC = **9h em Brasília/Maceió** (sem horário de verão). No plano
Hobby da Vercel o disparo pode cair em qualquer minuto dentro dessa hora, o que
basta.

**Fluxo de cada execução:**
1. `hoje = hojeEmBrasilia()`. Busca as cobranças `pending`/`aberta` de alunos
   ativos com `vencimento` entre `hoje − 30` e `hoje + 3`.
2. Para cada uma, calcula `d = hoje − vencimento` e escolhe o aviso **por
   janela, não por dia exato**, para um dia sem cron não fazer o aviso sumir:
   - `d_menos_3`: −3 ≤ d < 0
   - `vencimento`: 0 ≤ d < 3
   - `d_mais_3`: 3 ≤ d < 10
   - `d_mais_10`: d ≥ 10 (aluno **e** professores/admin)

   Manda só o tipo mais recente da janela. Se o cron ficar parado e voltar no
   dia +12, não dispara os quatro de uma vez.
3. **Trava antes de enviar** (o mesmo padrão de `registrarEventoWebhook`):
   `INSERT INTO avisos_cobranca (...) VALUES (...) ON CONFLICT DO NOTHING RETURNING id`.
   Sem linha devolvida, o aviso já saiu e é pulado.
4. **Confere de novo** o status da cobrança logo antes de enviar. Se foi paga
   nesse meio-tempo, marca `pulado`. É isso que faz os avisos **pararem assim
   que o pagamento é confirmado**: as cobranças pagas nem entram na consulta
   do passo 1.
5. Envia pelos canais permitidos para aquele destinatário: e-mail se
   `aceita_email_lembretes`; push se tiver inscrição (fase 2); WhatsApp se
   `aceita_whatsapp` e a fase 3 estiver ligada.
6. Atualiza para `enviado` (com `provedor_msg_id`) ou `falhou` (com `erro`). As
   linhas `falhou` com `tentativas < 3` voltam a ser tentadas na próxima
   execução, enquanto a janela continuar valendo.
7. Chama `recalcularStatusFinanceiro` para os alunos tocados (vira `atrasado`
   depois da carência).
8. Aluno com **vários meses em aberto**: um aviso só, consolidado ("2
   mensalidades em aberto, total hoje R$ …"), preso à cobrança mais antiga.

**Aviso D+10 ao professor:** e-mail para os professores ligados à turma do
aluno (`turmas.professor_id`; se a turma não tiver
professor, para todos os professores ativos) e para o admin. Cada um é uma
linha em `avisos_cobranca` com o próprio `destinatario_id`. Também conta no
contador do painel (§5.2).

**Textos** (`textos.ts`, ajustáveis), sempre com o valor de hoje:
- D−3: "Sua mensalidade de novembro (R$ 70,00) vence em 10/11. Pagando até lá,
  dezembro sai por R$ X. [Pagar no portal]"
- Dia: "Vence hoje…"
- D+3: "A mensalidade de novembro está em atraso. Valor hoje: R$ 71,52 (inclui
  multa de R$ 1,40 e juros de R$ 0,12). [Pagar no portal]"
- D+10: o mesmo para o aluno; para o professor: "Fulano está há 10 dias com
  novembro em aberto (R$ …). [Abrir no portal] [Avisar no WhatsApp]"

**Modo de teste:** `POST ...?simular=1` devolve a lista do que seria enviado,
sem gravar nada e sem enviar.

---

## 7. Fases 2 e 3

### Fase 2: Web Push (VAPID)
- Dependência `web-push`. Envs `VAPID_PUBLIC_KEY` (também como
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY`), `VAPID_PRIVATE_KEY`,
  `VAPID_SUBJECT=mailto:avisos@torakandojo.com`.
- `public/sw.js` (service worker do portal, escopo `portal.torakandojo.com`),
  `public/manifest.webmanifest` (no iPhone, o push só funciona com o portal
  instalado na tela inicial, iOS 16.4+).
- Rotas `POST/DELETE /api/conta/push` (salvam ou removem em `push_inscricoes`).
  Botão "Ativar notificações" em Minha conta.
- Novo `src/server/avisos/push.ts`. Resposta 404/410 do serviço de push apaga a
  inscrição.

### Fase 3: WhatsApp Cloud API oficial (Meta)
- **Só a API oficial.** Nada de Baileys, whatsapp-web.js, Venom ou similares:
  eles violam os termos e o número pode ser banido.
- Duas opções, à sua escolha:
  1. **Número dedicado** (chip novo) registrado na Cloud API.
  2. **Modo coexistência**: o número que já está no app WhatsApp Business
     continua no celular e também passa a ser usado pela API. Tem limitações
     (algumas funções do app mudam, histórico e grupos têm regras próprias) que
     convém conferir na documentação da Meta no momento da implantação.
- Pré-requisitos: Meta Business verificado, app no Meta for Developers e
  **modelos de mensagem da categoria "utilidade"** aprovados em pt_BR, um para
  cada tipo de aviso. A Meta cobra por mensagem de modelo, pela tabela dela.
- Envs: `WHATSAPP_TOKEN` (token de usuário do sistema), `WHATSAPP_PHONE_NUMBER_ID`,
  `WHATSAPP_WABA_ID`, `WHATSAPP_APP_SECRET` (para validar o webhook),
  `WHATSAPP_TEMPLATE_<TIPO>`.
- Novos: `src/server/avisos/whatsapp.ts` e
  `src/app/api/webhooks/whatsapp/route.ts` (status de entrega e resposta
  "PARAR", que vira `aceita_whatsapp = false`).
- Só envia com `aceita_whatsapp = true` e `whatsapp_optin_em` preenchido
  (LGPD). O botão manual da fase 1 continua existindo.

---

## 8. Regras visíveis: planos, termos e privacidade

> **Nota: a branch `feat/enxugar-site` (ainda fora da `main`) reescreve
> arquivos deste plano.**
> - `src/lib/precos.ts` (novo): `MENSALIDADE = "R$ 70"`, o preço da vitrine
>   usado pela landing e pela página de planos.
> - `src/app/planos/page.tsx` foi reescrita no estilo da landing e ficou bem
>   mais curta: um card de preço (R$ 70/mês, "primeira semana grátis",
>   primeira mensalidade no mês seguinte à matrícula), uma lista de 6 itens
>   "incluso" e uma faixa com três colunas curtas (Como começar; Pagamento:
>   PIX / Cartão / Em mãos; Turmas vindas do banco). Nessa versão, as regras de
>   atraso e desconto entram como **uma ou duas linhas** (por exemplo, na
>   coluna Pagamento), e não como a seção longa descrita abaixo.
> - A landing (`src/app/page.tsx`) agora diz "primeira semana grátis", e não
>   mais "primeira aula grátis".
>
> **Antes de implementar:** conferir se `feat/enxugar-site` já foi mesclada na
> `main`. Se não foi, perguntar ao usuário se o trabalho deve partir dela.

- `src/app/planos/page.tsx`: nova seção **"Vencimento, atraso e desconto"**,
  montada a partir de `parametrosCobranca()` (servidor). Mostra: vence dia 10
  (ou o próximo dia útil); quem paga em dia ganha R$ X (ou X %) no mês
  seguinte; depois de N dias de atraso, multa de X % e juros de X % ao mês
  pró-rata, com um exemplo em reais. Se um parâmetro estiver desligado, a
  linha some.
  - A frase "não há multa nem carência" (cancelamento) passa a ser "não há
    multa de cancelamento nem fidelidade", para não contradizer a multa por
    atraso.
  - Se `feat/enxugar-site` for mesclada antes, o preço da vitrine passa a sair
    de `src/lib/precos.ts`. Este plano mantém a cobrança lendo
    `VALOR_MENSALIDADE_CENTAVOS` e **conferir que a env está em 7000 na
    Vercel** (o padrão do código é 5000).
- `src/app/termos/page.tsx`, §"pagamentos": resumo das mesmas regras, lidas do
  mesmo objeto, mais os canais de aviso (e-mail, portal e, com autorização,
  WhatsApp) e como desligar cada um.
- `src/app/privacidade/page.tsx`: incluir o Resend (e-mail), o serviço de push
  e a Meta (WhatsApp) como operadores, a finalidade "avisos de cobrança", a
  base legal (o advogado confirma: execução de contrato para avisos
  essenciais, consentimento para WhatsApp) e o direito de revogar.
- **O contrato de matrícula** (fora do código) precisa trazer as mesmas
  regras. `COBRANCA_REGRAS_DESDE` garante que nada retroage.

---

## 9. Como testar sem tocar na produção

- **O `.env` local aponta para o banco de PRODUÇÃO.** Antes de qualquer
  implementação: criar um branch no Neon (ex.: `dev-cobranca`) e um
  `.env.local` apontando para ele. Migração e testes rodam lá.
- Testes unitários das funções puras de `src/lib/cobranca/calculo.ts` (o
  projeto ainda não tem framework de testes: proposta, `vitest` só como
  dependência de desenvolvimento). Casos: arredondamento, carência, virada de
  mês, `regrasDesde`, fevereiro, multa no teto, desconto com M estornada.
- Mercado Pago e Stripe em modo sandbox/teste no Preview da Vercel, com as
  chaves de teste.
- E-mail: `AVISOS_EMAIL_SOMENTE_PARA` no Preview e cron com `?simular=1`.

---

## 10. Ordem de implementação (cada etapa = um commit local; push só com você)

1. `parametros.ts` + `calculo.ts` + `datas.ts` + testes. Nada muda para
   ninguém: tudo desligado.
2. Migração `011` (no branch do Neon; em produção só junto com você).
3. `recalcularStatusFinanceiro` + correção dos webhooks + status `atrasado`.
4. Checkout de cobrança atrasada com valor do dia (PIX, Stripe, webhooks,
   `CheckoutModal`).
5. Baixa manual com "recebido em", composição e dispensa.
6. Desconto na geração (`garantirCobrancaDoMes`).
7. Banner do aluno + `GET /api/conta/mensalidade`.
8. Resend + `textos.ts` + cron diário + `avisos_cobranca` + descadastro.
9. Lista de atrasados + botão do WhatsApp + seção de avisos em Minha conta +
   telefone no cadastro.
10. Planos, termos e privacidade.
11. Fase 2 (push). Fase 3 (WhatsApp Cloud API), quando houver número.

---

## 11. Decisões em aberto

### Para o advogado (valores entram só como env, nunca no código)

| Parâmetro | Env | Referência citada | Pergunta |
|---|---|---|---|
| Multa por atraso | `COBRANCA_MULTA_BP` | 200 (2 %, teto do CDC art. 52 §1º) | Pode? Quanto? Incide sobre o valor com ou sem desconto? |
| Juros de mora | `COBRANCA_JUROS_BP_MES` | 100 (1 %/mês ≈ R$ 0,02/dia sobre R$ 70) | Simples e pró-rata por dia está certo? Contam desde o vencimento ou só depois da carência? |
| Carência | `COBRANCA_CARENCIA_DIAS` | 0 | Quantos dias antes de começar a multa? |
| Desconto de pontualidade | `COBRANCA_DESCONTO_CENTAVOS` **ou** `COBRANCA_DESCONTO_BP` | — | Valor fixo ou %? O formato "paga M em dia → desconto em M+1" é seguro? (O "desconto de pontualidade" no mesmo mês às vezes é questionado como multa disfarçada; vale perguntar.) |
| Início das regras | `COBRANCA_REGRAS_DESDE` | primeira competência depois do aviso aos alunos | Quanto tempo de aviso prévio aos alunos atuais? Precisa de aditivo ao contrato? |
| Vencimento em fim de semana | `COBRANCA_VENCIMENTO_DIA_UTIL` | `true` | Empurrar para o dia útil seguinte? E os feriados? |
| Base legal dos avisos | — | — | E-mail de cobrança sem consentimento (execução de contrato) e WhatsApp só com consentimento: está certo? |

### Para você (produto)
- **Menores (7–12 anos):** os avisos de cobrança deveriam ir para o
  **responsável**, não para a criança. Hoje não existe nenhum campo de
  responsável (o "Telefone do responsável" do cadastro é descartado). Proposta
  para uma etapa futura: tabela `responsaveis` (nome, e-mail, telefone,
  opt-ins) ligada ao aluno, e os avisos de menores indo para ela. Até lá, os
  avisos vão para o e-mail da conta do aluno, que no cadastro já é descrito
  como "e-mail do aluno ou responsável".
- Primeira mensalidade de aluno novo tem desconto? (Proposta: não.)
- O professor pode dispensar só multa e juros, ou também dar desconto avulso?
  (Proposta: só dispensar encargos.)
- Quem recebe o alerta D+10: professores da turma + admin, ou só o admin?
- Depois do D+10, os avisos param (proposta) ou continuam toda semana?

### Dependências externas (bloqueiam a implementação)
- (a) Resposta do advogado sobre a tabela acima.
- (b) Número novo de WhatsApp, ou a decisão de usar o modo coexistência
  (só bloqueia a fase 3).
- (c) Conta no Resend, domínio adicionado e os 4 registros DNS do §5.3
  criados e verificados.

---

## Fora do escopo (anotado para depois)
- O webhook do Mercado Pago marca o aluno como `ativo` mesmo com outros meses
  em aberto (resolvido na etapa 3).
- `competenciaDoMes()` usa UTC (resolvido pelo uso de `hojeEmBrasilia()` no
  que é novo; as rotas antigas continuam como estão).
- `VALOR_MENSALIDADE_CENTAVOS` tem padrão 5000 no código: conferir se a env da
  Vercel está em 7000.
