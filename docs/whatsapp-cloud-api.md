# WhatsApp automático (Cloud API da Meta): teste com o número gratuito

O código da fase 3 já está pronto e **desligado** (`WHATSAPP_ATIVO=0`). Este
guia liga o teste usando o **número de teste gratuito** que a Meta dá a todo
app novo. Ele envia só para até **5 números cadastrados** por você, então dá
para testar com o seu próprio celular sem chip novo e sem risco para o número
do dojo.

**O que este teste prova:** que o portal consegue mandar a mensagem, que o
modelo chega bonito no celular e que o opt-in e o piloto são respeitados.

**O que ele não resolve:** mandar para os alunos. Para isso é preciso um número
de verdade (chip novo ou o modo coexistência com o número atual), a empresa
verificada no Meta Business e um modelo de mensagem aprovado. Isso fica para
quando o piloto por e-mail e portal estiver redondo.

> Nunca use bibliotecas não oficiais (Baileys, whatsapp-web.js, Venom etc.).
> Elas imitam o WhatsApp Web, violam os termos e o número pode ser banido.

---

## 1. Criar o app na Meta (uns 15 minutos)

1. Entre em <https://developers.facebook.com/> com o seu Facebook e aceite os
   termos de desenvolvedor (se for a primeira vez).
2. **Meus apps → Criar app**.
   - Caso de uso: **"Outro"**, depois tipo **"Empresa"** (Business).
   - Nome: `Torakan Avisos`. E-mail de contato: o seu.
   - Portfólio empresarial: crie um ou escolha o que já tiver.
3. No painel do app, em **Adicionar produtos**, clique em **WhatsApp →
   Configurar**.
4. Vá em **WhatsApp → Configuração da API** (API Setup). Ali aparecem:
   - **Número de teste** (o "De"), com o **ID do número de telefone**
     (`Phone number ID`). Anote esse ID.
   - Um **token de acesso temporário** (vale 24 h). Serve para o primeiro
     teste.
5. Em **"Para"** (To), clique em **Gerenciar lista de números** e adicione o
   **seu celular**. Chega um código no WhatsApp; confirme. (Até 5 números.)
6. Ainda nessa tela, clique em **Enviar mensagem**: deve chegar o
   "Hello World" da Meta no seu WhatsApp. Se chegou, a conta está pronta.

## 2. Token que não expira em 24 h (para deixar ligado no piloto)

1. Em <https://business.facebook.com/settings> → **Usuários → Usuários do
   sistema → Adicionar**: nome `torakan-avisos`, função **Admin**.
2. **Adicionar ativos** → Apps → `Torakan Avisos` → **Controle total**.
   E também a conta do WhatsApp (WhatsApp Accounts) → **Controle total**.
3. **Gerar novo token** → app `Torakan Avisos` → validade **Nunca** →
   permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
4. Copie o token **uma vez só** e cole direto na Vercel (passo 3). Não mande
   por chat nem guarde em arquivo do projeto.

## 3. Variáveis na Vercel (projeto torakan-academy)

| Variável | Valor | Tipo |
|---|---|---|
| `WHATSAPP_ATIVO` | `1` | normal |
| `WHATSAPP_TOKEN` | o token do passo 2 | **Sensitive** |
| `WHATSAPP_PHONE_NUMBER_ID` | o ID anotado no passo 1.4 | normal |
| `WHATSAPP_TEMPLATE` | `hello_world` (para começar) | normal |
| `WHATSAPP_TEMPLATE_IDIOMA` | `en_US` | normal |

Depois, **Redeploy** para as variáveis valerem.

## 4. Quem recebe

O cron só manda WhatsApp para quem:
- está no piloto (`AVISOS_MODO=piloto` e a conta marcada no painel), **e**
- marcou "Aceito receber avisos da academia pelo WhatsApp" em Minha conta,
  **e**
- tem o telefone (o próprio ou o do responsável, se for menor) na lista de
  números de teste da Meta. Para qualquer outro número, a Meta recusa e o
  aviso fica registrado como `falhou` (erro 131030), sem afetar o e-mail.

Na conta de aluno de teste, coloque o **seu** celular em Minha conta e marque
o aceite.

## 5. Modelo próprio, em português (opcional, ainda no número de teste)

O `hello_world` vem pronto, mas é em inglês e não fala de mensalidade. Para o
texto de verdade:

1. **WhatsApp → Gerenciador do WhatsApp → Modelos de mensagem → Criar**.
2. Categoria **Utilidade**, nome `aviso_mensalidade`, idioma **Português
   (BR)**.
3. Corpo, com três variáveis:

   ```
   Olá, {{1}}! A mensalidade de {{2}} no Torakan Dojo {{3}}. Você pode pagar pelo portal ou em mãos com o professor. Se já pagou, desconsidere.
   ```

   Exemplos pedidos pela Meta: `Ana`, `dezembro/2026`, `vence dia 10/12`.
4. Botão opcional: **Visitar site** → `https://portal.torakandojo.com/portal/aluno`.
5. Envie para análise (costuma sair em minutos). Aprovado, troque na Vercel:
   `WHATSAPP_TEMPLATE=aviso_mensalidade` e `WHATSAPP_TEMPLATE_IDIOMA=pt_BR`, e
   faça o redeploy.

O código manda as três variáveis na ordem: saudação, mês e situação ("vence
dia 10/12", "vence hoje", "venceu em 10/11").

## 6. Conferir

- No banco: `SELECT * FROM avisos_cobranca WHERE canal = 'whatsapp' ORDER BY id DESC;`
  `status = 'enviado'` com o id da mensagem da Meta, ou `falhou` com o erro.
- Para testar sem esperar o dia certo, rode o cron com uma data fingida, só no
  Preview:
  `curl -H "Authorization: Bearer $CRON_SECRET" "https://<preview>/api/crons/payment-reminders?hoje=2026-12-07"`.

## Custos

O número de teste é gratuito. Em produção, a Meta cobra por mensagem de modelo
entregue (a categoria "utilidade" é a mais barata), pela tabela dela para o
Brasil. Mensagens que o aluno inicia e respostas dentro de 24 h seguem as
regras de janela de atendimento da Meta.

## Ainda não feito (para a produção de verdade)

- Webhook de status e de "PARAR" (quem responder "parar" deveria virar
  `aceita_whatsapp = false` automaticamente). No teste não é necessário.
- Número definitivo (chip novo ou coexistência), verificação da empresa e
  limites de envio.
