# Banco de dados - Bolão WDD

Fonte oficial do schema a partir de 2026-11. A pasta `Querys/` fica só como histórico.

## Regras

- Rodar as migrations **em ordem**, no SQL Editor do Supabase, uma por vez.
- Toda migration nova ganha um nome `AAAAMMDDHHMMSS_descricao.sql` posterior à última.
- Nunca editar uma migration já aplicada: crie uma nova.
- **PRODUÇÃO não recebe nada em 2026.** Janela de aplicação: 23–24/01/2027.

## Ordem e status

| Migration | O que faz | DEV | PROD |
|---|---|---|---|
| `20261101000000_baseline.sql` | Tabelas principais, `is_admin`, RLS | já existia | jan/2027 (reinstalação) |
| `20261101000100_coins_schema.sql` | Carteira, extrato, configurações de Coins | já existia | jan/2027 |
| `20261101000200_coins_wallet_init.sql` | Inicialização de carteiras | já existia | jan/2027 |
| `20261101000300_coins_admin_adjustment.sql` | Ajuste manual auditado | já existia | jan/2027 |
| `20261101000400_coins_round_rewards.sql` | Prêmios por rodada (versão antiga) | já existia | jan/2027 |
| `20261101000500_coins_store.sql` | Loja e inventário | já existia | jan/2027 |
| `20261114120000_fix_get_visible_bets.sql` | Fase 0: fuso horário + bloqueio anon | ✅ 2026-11-14 | jan/2027 |
| `20261115100000_fix_bets_rls_is_admin.sql` | Fase 1: remove leitura direta de bets em UTC, `is_admin` definer, índices | ✅ 2026-11-15 | jan/2027 |
| `20261115110000_seasons.sql` | Fase 1: temporadas; dados atuais = 2026, ativa = 2027 | ✅ 2026-11-15 | jan/2027 |
| `20261115120000_get_ranking.sql` | Fase 1: ranking no banco com regra de desempate | ✅ 2026-11-15 | jan/2027 |
| `20261115130000_coins_season_ties.sql` | Fase 1: Coins por temporada, empate, admin só leitura | ✅ 2026-11-15 | jan/2027 |
| `20261116100000_app_snapshot.sql` | Fase 2: carimbo de versão, snapshot da temporada, extrato filtrado | ✅ 2026-11-16 | jan/2027 |
| `20261116110000_ranking_history.sql` | Visual novo: histórico do ranking (setas, últimas rodadas, corrida pelo título) | ✅ 2026-11-16 | jan/2027 |
| `20261116120000_season_names.sql` | Nome das temporadas com acento | ✅ 2026-11-16 | jan/2027 |
| `20261117100000_coin_texts_accents.sql` | Fase 4: textos de WDD Coins com acento (extrato, erros, item da loja) | ✅ 2026-11-15 | jan/2027 |
| `20261118100000_season_admin.sql` | Fase 5: admin cria e ativa temporadas (`create_season`, `activate_season`) | ✅ conferido 2026-12-08 | jan/2027 |
| `20261119100000_participants.sql` | Fase 7: `profiles.active` (conta desativada pelo admin) | ✅ conferido 2026-12-08 | jan/2027 |
| `20261120100000_coins_continuous.sql` | Fase 10: Coins não zeram (saldo transportado ao ativar temporada), bônus de boas-vindas uma vez, itens permanentes | ✅ conferido 2026-12-08 | jan/2027 |
| `20261127100000_challenges.sql` | Fase 11: desafios entre participantes (`coin_challenges`, criar/responder/cancelar, liquidação automática ao processar a rodada) | ✅ conferido 2026-12-08 | jan/2027 |
| `20261128100000_achievements.sql` | Fase 12: conquistas (`coin_achievements`, `get_achievements`) e itens de futebol liberados por conquista | ✅ conferido 2026-12-08 | jan/2027 |
| `20261129100000_equip_items.sql` | Fase 13: equipar/remover itens (um por espaço) e `get_equipped_cosmetics` | ✅ conferido 2026-12-08 | jan/2027 |
| `20261130100000_store_admin.sql` | Fase 14: regras do catálogo (espaço, raridade, código) e bucket público `store-items` para imagens (só admin envia) | ✅ conferido 2026-12-08 | jan/2027 |
| `20261201100000_avatars.sql` | Avatares: time do coração (`set_favorite_team`, `get_favorite_teams`) e espaço "Avatar" na loja | ✅ conferido 2026-12-08 | jan/2027 |
| `20261202100000_auto_standings.sql` | Classificação automática: `seasons.standings_mode`, `compute_standings`, recálculo por gatilho nos jogos, `set_standings_mode` (admin) | ✅ 2026-12-08 | jan/2027 |
| `20261208100000_season_champions.sql` | Galeria de campeões: `season_champions` (pódio final por temporada, leitura para todos), `record_season_podium` (interno) e `activate_season` grava o pódio da temporada que encerra | ✅ conferido 2026-12-08 | jan/2027 |
| `20261209100000_scoring_2027.sql` | Pontuação de 2027: "na trave" vale 6 pontos (só troca se ainda estiver no padrão 7) | pendente | jan/2027 |

> **DEV, Fase 10:** a migration `20261120100000_coins_continuous.sql` não tinha sido rodada no DEV e foi completada em 2026-12-08 só com as partes que faltavam. Rodar o arquivo original depois das Fases 11 e 12 desfaria parte delas (tipo de lançamento `challenge_loss` e a compra da loja). Num banco novo (CI, produção na Fase 9), rode todas as migrations na ordem normalmente. Para conferir qualquer banco, use `tests/migrations_status_check.sql`.

Banco novo do zero: rode todas na ordem acima. É assim que a produção será instalada em jan/2027 (instalação limpa, sem o histórico de 2026). O CI confere isso em todo PR: o job **Banco do zero** sobe um Supabase local vazio, aplica todas as migrations e roda os testes abaixo.

> A partir da Fase 2, o front depende de `get_app_snapshot`, `get_ranking`, `get_season_bets` e `app_meta`. Publicar o front novo **só depois** de aplicar as migrations no mesmo ambiente.

## Testes (somente DEV, não gravam nada)

| Script | Quando rodar |
|---|---|
| `tests/fase0_get_visible_bets_check.sql` | Depois da Fase 0 |
| `tests/fase1_check.sql` | Depois das 4 migrations da Fase 1 |
| `tests/fase2_check.sql` | Depois da migration da Fase 2 |
| `tests/fase5_check.sql` | Depois da migration da Fase 5 |
| `tests/fase7_check.sql` | Depois da migration da Fase 7 |
| `tests/fase10_check.sql` | Depois da migration da Fase 10 |
| `tests/fase11_check.sql` | Depois da migration da Fase 11 |
| `tests/fase12_check.sql` | Depois da migration da Fase 12 |
| `tests/fase13_check.sql` | Depois da migration da Fase 13 |
| `tests/fase14_check.sql` | Depois da migration da Fase 14 |
| `tests/avatars_check.sql` | Depois da migration dos avatares |
| `tests/auto_standings_check.sql` | Depois da migration da classificação automática |
| `tests/champions_check.sql` | Depois da migration da galeria de campeões |
| `tests/migrations_status_check.sql` | A qualquer momento: mostra quais migrations o banco tem (OK) e quais faltam (FALHOU) |

Fase 14 no Supabase hospedado: se o SQL Editor recusar as policies de `storage.objects` (dono da tabela), crie o bucket `store-items` como público em **Storage** e as 3 policies (insert, update, delete para `authenticated` com `bucket_id = 'store-items' and public.is_admin()`) em **Storage → Policies**.

`tests/ci_seed.sql` é só do CI (cria 2 participantes fictícios num banco vazio). Nunca rode no DEV nem no PROD.

### Rodar o banco do zero na sua máquina (opcional, precisa do Docker)

O mesmo teste do job **Banco do zero** do CI, sem tocar no DEV nem no PROD:

```bash
npx supabase@3.2.0 db start          # sobe um Postgres local vazio (porta 54322)
npx supabase@3.2.0 migration up      # aplica todas as migrations em ordem
PSQL_CONTAINER=supabase_db_bolao-wdd bash scripts/ci-db-check.sh   # testes SQL
npx supabase@3.2.0 stop --no-backup  # desliga e apaga o banco local
```

Na primeira vez o Docker baixa as imagens do Supabase (alguns minutos).

## Edge Functions

| Função | O que faz | DEV | PROD |
|---|---|---|---|
| `functions/admin-users` | Fase 7: admin cria participante, redefine senha e desativa/reativa conta | pendente | jan/2027 |

Usa a chave de serviço que o próprio Supabase injeta na função (`SUPABASE_SERVICE_ROLE_KEY`): nada de chave no navegador, no `.env` ou no repositório. Só responde a admin.

**Publicar pelo painel** (sem instalar nada): Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor** → nome `admin-users` → apague o exemplo, cole o conteúdo de `functions/admin-users/index.ts` → **Deploy function**. Deixe ligada a opção **Verify JWT** (padrão).

**Publicar pelo CLI** (alternativa): `npx supabase@3.2.0 login` e depois `npx supabase@3.2.0 functions deploy admin-users --project-ref <ref do projeto>`.

**Testar na sua máquina** (Docker, nunca contra DEV/PROD): suba o Supabase local completo e rode o roteiro de 18 verificações:

```bash
npx supabase@3.2.0 start -x studio,imgproxy,inbucket,mailpit,realtime,storage-api,logflare,vector,supavisor,postgres-meta
eval "$(npx supabase@3.2.0 status -o env)" && API_URL=$API_URL ANON_KEY=$ANON_KEY SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY node scripts/test-admin-users.mjs
npx supabase@3.2.0 stop --no-backup
```

## Consumo (Supabase Free)

| Ação no app | Antes da Fase 2 | Depois |
|---|---|---|
| Abrir o app / trocar de tela | 6 consultas, todas as apostas de todas as temporadas | 1 consulta de poucos bytes (carimbo); snapshot só se algo mudou |
| Ranking geral / rodada | Calculado no navegador com todas as apostas | `get_ranking`: 1 linha por participante, cacheado por versão |
| Extrato de um participante | Já vinha junto (todas as apostas) | Sob demanda, só daquele participante |
| Admin salva placar/bônus/jogo | Recarregava a base inteira a cada ação | Nenhuma recarga; sincroniza pelo carimbo |
| Admin salva CSV da classificação | ~20 a 40 chamadas | 2 chamadas |
| Admin exclui rodada | 1 chamada por jogo + 1 | 1 chamada (cascata no banco) |

## Scripts de leitura

- `scripts/fase1_inspect_schema.sql`: exporta a estrutura atual em JSON (não altera nada).

## Regras de negócio no banco

- **Desempate:** pontos → cravadas → na trave → jogos apostados. Persistindo, posição compartilhada (1, 1, 3) e cada empatado recebe o prêmio integral de Coins.
- **Ranking:** por temporada (zera todo ano). Histórico/Hall da Fama será derivado de `season_key`.
- **Palpites dos outros:** só via RPC (`get_visible_bets`, `get_ranking`), liberados no horário de Brasília do jogo.
- **Saldo de Coins:** só muda pelas RPCs; todo movimento fica no extrato.
