-- Bolao WDD - Quais migrations estao aplicadas neste banco (DEV ou producao)
-- Rode o arquivo INTEIRO no SQL Editor. So le; nao grava nada.
-- Para cada migration, confere um objeto que so ela cria ou muda.
-- FALHOU = falta rodar a migration (na ordem da lista). A Edge Function admin-users
-- nao aparece aqui: confira em Supabase -> Edge Functions.

with checks (ordem, migration, aplicada) as (
    values
    (1, '20261101000000_baseline', to_regprocedure('public.is_admin()') is not null),
    (2, '20261101000100_coins_schema', to_regclass('public.coin_wallet_summary') is not null),
    (3, '20261101000200_coins_wallet_init', exists (select 1 from pg_proc where proname = 'initialize_coin_wallets_for_season' and pronamespace = 'public'::regnamespace)),
    (4, '20261101000300_coins_admin_adjustment', exists (select 1 from pg_proc where proname = 'adjust_coin_wallet_by_admin' and pronamespace = 'public'::regnamespace)),
    (5, '20261101000400_coins_round_rewards', to_regclass('public.coin_round_processes') is not null),
    (6, '20261101000500_coins_store', to_regclass('public.coin_user_items') is not null),
    (7, '20261114120000_fix_get_visible_bets', exists (select 1 from pg_proc where proname = 'get_visible_bets' and pronamespace = 'public'::regnamespace)),
    (8, '20261115100000_fix_bets_rls_is_admin', coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.is_admin()')), false)),
    (9, '20261115110000_seasons', to_regclass('public.seasons') is not null),
    (10, '20261115120000_get_ranking', exists (select 1 from pg_proc where proname = 'get_ranking' and pronamespace = 'public'::regnamespace)),
    (11, '20261115130000_coins_season_ties', exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'admins read coin wallets')),
    (12, '20261116100000_app_snapshot', exists (select 1 from pg_proc where proname = 'get_app_snapshot' and pronamespace = 'public'::regnamespace)),
    (13, '20261116110000_ranking_history', exists (select 1 from pg_proc where proname = 'get_ranking_history' and pronamespace = 'public'::regnamespace)),
    (14, '20261116120000_season_names', not exists (select 1 from public.seasons where name in ('Brasileirao 2026', 'Brasileirao 2027'))),
    (15, '20261117100000_coin_texts_accents', exists (select 1 from pg_proc where proname = 'process_round_coin_rewards' and pronamespace = 'public'::regnamespace and prosrc like '%Bônus por placar exato%')),
    (16, '20261118100000_season_admin', exists (select 1 from pg_proc where proname = 'create_season' and pronamespace = 'public'::regnamespace)),
    (17, '20261119100000_participants', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'active')),
    (18, '20261120100000_coins_continuous', exists (select 1 from pg_proc where proname = 'carry_coin_balances' and pronamespace = 'public'::regnamespace)
                                           and exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'users read owned store items')),
    (19, '20261127100000_challenges', to_regclass('public.coin_challenges') is not null),
    (20, '20261128100000_achievements', to_regclass('public.coin_achievements') is not null),
    (21, '20261129100000_equip_items', exists (select 1 from pg_proc where proname = 'equip_store_item' and pronamespace = 'public'::regnamespace)),
    (22, '20261130100000_store_admin', exists (select 1 from pg_proc where proname = 'touch_coin_store_item' and pronamespace = 'public'::regnamespace)),
    (23, '20261201100000_avatars', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'favorite_team')),
    (24, '20261202100000_auto_standings', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'seasons' and column_name = 'standings_mode')),
    (25, '20261208100000_season_champions', to_regclass('public.season_champions') is not null
                                           and exists (select 1 from pg_proc where proname = 'activate_season' and pronamespace = 'public'::regnamespace and prosrc like '%record_season_podium%')),
    (26, '20261209100000_scoring_2027', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'scoring_settings' and column_name = 'near_miss_points' and column_default like '6%'))
)
select ordem, migration, case when aplicada then 'OK' else 'FALHOU (falta rodar)' end as status
from checks
order by ordem;
