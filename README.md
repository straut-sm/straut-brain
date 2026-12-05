# Straut Brain

Sistema interno da Straut Marketing para controlar conteúdos, aprovações e clientes.

## Endereços

| Rota | Quem acessa | O que é |
|---|---|---|
| `/login` | Straut | Login (Supabase Auth, e-mail e senha) |
| `/` | Straut | Painel de controle |
| `/c/[cliente]` | Straut | Página da cliente em modo de edição |
| `/p/[cliente]` | Cliente | Link compartilhado com a senha da página, sem conta |
| `/c/[cliente]/producao/[id]` | Straut | Dia de produção: roteiros para gravar, em lista (ordem, gravado, escondido) |
| `/p/[cliente]/producao/[id]` | Cliente | O mesmo dia de produção, só para ver |
| `/g/[código]` | Quem grava (sem login) | Link de gravação do dia de produção: marca, reordena e edita título e roteiro |
| `/api/bots/...` | Bots (OpenBot) | API dos bots, com a chave `BOTS_API_KEY` (veja abaixo) |

Produção: `painel.strautmarketing.com` (Vercel).

## Arquitetura

- **Next.js 15** (App Router) + TypeScript + Tailwind CSS 4, com a identidade visual Straut.
- **Supabase** (região São Paulo): banco Postgres, login da Straut e armazenamento privado
  (buckets `midia` e `arquivos`).
- O banco fica **fechado**: RLS ativo e nenhuma permissão para `anon` ou `authenticated`. Todo acesso
  passa por Server Actions (`src/app/actions.ts`), que conferem antes:
  - o login da Straut (o usuário precisa estar na tabela `admins`); ou
  - o cookie assinado da cliente (HMAC), criado depois de conferir a senha (bcrypt).
- Mídias e arquivos são enviados direto do navegador ao Supabase, com links de upload assinados
  pelo servidor, e exibidos por links temporários (1 h).
- A estrutura do banco está em `supabase/migrations/`.

## Variáveis de ambiente

Copie para `.env.local` (local) e para **Vercel → Settings → Environment Variables** (produção):

| Variável | Onde obter |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → Publishable key |
| `SUPABASE_SECRET_KEY` | Supabase → API Keys → Secret keys (**nunca** comitar) |
| `CLIENT_SESSION_SECRET` | Texto aleatório com 32 caracteres ou mais |
| `BOTS_API_KEY` | Chave da API dos bots: texto aleatório com 32 caracteres ou mais, a mesma no OpenBot. Sem ela, a API fica fechada |

## API dos bots

Porta de acesso dos bots do OpenBot, em `src/app/api/bots/[...path]/route.ts` (roteador) e
`src/lib/bots.ts` (regras). A documentação completa, com as rotas e exemplos, fica no repositório do
time: `straut-team/integracoes/api-dos-bots.md`.

- Cabeçalhos: `Authorization: Bearer <BOTS_API_KEY>` e `X-Bot: <nome-do-bot>`.
- Limite de 60 requisições por minuto por bot; toda chamada fica registrada em `bot_requests`.
- Também leem as métricas do Instagram, os dias de produção (e montam a lista: `PUT /producao/:id/lista`
  define o que vai ser gravado e esconde o resto) e a aba Tendências
  (criam e editam rascunhos e usam "Virar roteiro"; liberar para a cliente continua só no painel).
- **Métricas:** a Analista grava os números do mLabs com `PUT /clientes/:slug/metricas` (nunca troca um
  motivo do top 3 escrito pela Straut). Os outros bots só leem.
- **Novidades:** `GET /novidades?desde=` devolve o histórico e os comentários novos desde aquele momento,
  para os bots agirem só quando algo mudou, em vez de varrer o painel.
- Os bots podem apagar, marcar como publicado e aceitar sugestões. Aprovar, restaurar versões e o
  cadastro das clientes continuam só no painel.
- **Lixeira:** apagar (pelo painel ou pela API) só marca `deleted_at`. O item fica 30 dias na Lixeira
  (botão no topo do painel), pode ser restaurado e depois é apagado de vez, com os arquivos, pela
  rotina diária `/api/cron/lixeira` (Vercel Cron, `vercel.json`) e por uma limpeza oportunista ao abrir
  o painel. Código em `src/lib/trash.ts`.
- O histórico guarda o nome do bot em `block_history.bot`. A Straut vê "Straut · bot design"; a
  cliente vê só "Straut".
- Comentários dos bots são internos (`block_comments.internal`): só a Straut vê.
- **Documentos da cliente** (área Arquivos, `client_files`): os bots listam (`GET /clientes/:slug/documentos`), baixam
  (`GET /documentos/:id`, link de 10 min) e enviam só PDF (`.../documentos/upload-url` + `POST .../documentos`).
  Apagar documentos continua só pelo painel.
- Nunca devolve senha, dia de pagamento, observações nem chaves.

## Dia de produção

Evento no calendário (tabela `events`, `kind = producao`). Não é post: não conta na meta e não tem status.
A página lista os roteiros da cliente ainda não gravados em outro dia de produção. A ordem e as marcações
(`production_items.state`: `pendente`, `gravado`, `oculto`) são só visuais: não mudam a data nem o status do bloco.
Apagar o evento manda para a Lixeira. Código em `src/components/ProductionView.tsx`.

**Roteiro e direcionamento:** no roteiro, o campo `script` fica só com a fala da cliente; as orientações de
gravação ficam em `blocks.direction` (Direcionamento), que a cliente vê mas não sugere, e que aparece também no
link de gravação. A sugestão da cliente (`blocks.suggestion`, `src/lib/suggestion.ts`) pode trazer roteiro e
legenda juntos: `{ at, parts: [{ field, original, proposed }] }`.

**Link de gravação** (`/g/[código]`, sem login): a Straut cria no próprio dia de produção (botão "Link de gravação" no
cabeçalho → "Criar link"), e o
código aleatório fica em `events.share_token`; "Desativar" apaga o código e o link para de funcionar. Quem tem o
link vê só o que a gravação precisa (sem legenda, comentários, mídias, métricas nem observações internas) e pode
marcar gravado/escondido, reordenar e editar título e roteiro. Cada edição entra no histórico do bloco com o nome
"Link de gravação" e a versão anterior (ações `shared*` em `src/app/actions.ts`, `loadSharedProduction` em
`src/lib/data.ts`).

## Métricas do Instagram

Os números vêm do mLabs. A rotina do Claude grava em `ig_posts` (um post por linha, com alcance, salvamentos,
compartilhamentos etc.) e `ig_followers` (seguidores por dia), e marca `clients.metrics_synced_at`. Cliente
sem essa data aparece desfocada, com "Aguardando sincronização". O cálculo é feito no navegador
(`src/lib/metrics.ts`):

- Cinco números: alcance médio, visualizações (soma do mês; o mLabs só traz dos reels), seguidores, salvamentos e
  compartilhamentos.
- Mês atual (dia 1 até hoje) contra os mesmos dias do mês anterior. Menos de 5% de diferença = estável.
- Estrela no calendário: alcance acima da média da cliente nos últimos 90 dias (mínimo de 3 posts).
- Top 3 do mês: maior soma de alcance + salvamentos + compartilhamentos. O motivo (`ig_posts.reason`) é
  escrito pelo Claude (`reason_by = 'Claude'`) e pode ser editado pela Straut na página da cliente.
- Post ↔ bloco: pelo link colado no bloco (`blocks.instagram_url`); sem link, pela mesma data e formato.

Rotina diária: desde 27/11/2026 é da **Analista** (bot do OpenBot, seg a sex às 9h), que busca os últimos 45 dias no
mLabs e grava pela API dos bots (`PUT /api/bots/clientes/:slug/metricas`), com o motivo dos 3 melhores posts do mês.
A antiga tarefa do Claude (`painel-metricas-mlabs`) foi desligada; o script `scripts/sync-metrics.mjs` fica para
cargas manuais. Na página principal, o resumo do mês fica dentro do cartão de cada cliente
(`src/components/MetricsOverview.tsx`), junto com as aprovações pendentes e os atalhos.

## Aba Tendências

Página `/c/[slug]/tendencias` (Straut: edita, libera, "Virar roteiro") e `/p/[slug]/tendencias` (cliente: só lê o
que foi liberado). A página `/tendencias` (botão Tendências no topo do painel, com o número de semanas
pendentes) junta numa lista só as semanas ainda não liberadas de todas as clientes ativas, para revisar e liberar
sem abrir a página de cada uma (`src/components/TrendsApproval.tsx`, `loadPendingTrends` em `src/lib/data.ts`). Tabela `trend_items`: uma linha por item, `kind` = `mercado` | `referencia` | `stories`,
agrupados por `week_of` (segunda-feira). O antigo `gravar` saiu em 27/11/2026 (repetia as referências): cada
referência tem "Virar roteiro" (`src/lib/trends.ts`), que cria o roteiro com o texto, o "como adaptar" e o link. A semana só aparece para a cliente com `published_at` preenchido (botão
"Liberar para a cliente"). `clients.trends_seen_at` controla o aviso "nova" no botão da cliente. A Social Media
(bot do OpenBot, segunda às 7h) pesquisa e grava a semana como rascunho pela API (a antiga tarefa do Claude,
`painel-tendencias-semana`, foi desligada em 27/11/2026).
Apagar manda para a Lixeira.

## Como rodar

Requer Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Abra http://localhost:3000.

## Administradores

Crie o usuário em Supabase → Authentication → Users e depois adicione-o à tabela `admins`:

```sql
insert into public.admins (user_id) select id from auth.users where email = 'email@exemplo.com';
```

Mantenha **"Allow new users to sign up"** desligado no Supabase.
