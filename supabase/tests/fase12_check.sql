-- Bolao WDD 2027 - Fase 12: verificacao das conquistas (somente DEV)
-- Rode DEPOIS da migration 20261128100000_achievements.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado.
--
-- Cenario para A (temporada ativa): 3 jogos 0x0 cravados, 3 desafios vencidos
-- (criados por A) e 2 premios de 1o lugar na rodada.
-- Esperado: Matador 3/3 (liberado), Artilheiro 3/5, Craque 2/3, Paredao 3/3
-- (liberado), Provocador 3/10. A Luva de Goleiro (Paredao) fica bloqueada
-- antes dos jogos e liberada depois.

drop table if exists pg_temp.fase12_resultado;
create temp table fase12_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_admin uuid := gen_random_uuid();
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_season text := public.current_season_key();
    v_wallet uuid;
    v_glove uuid;
    v_past date := ((now() at time zone 'America/Sao_Paulo') - interval '3 days')::date;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_admin, 'f12_admin@teste.local', 'authenticated', 'authenticated'),
            (v_a, 'f12_a@teste.local', 'authenticated', 'authenticated'),
            (v_b, 'f12_b@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_admin, 'f12_admin', 'F12 Admin', 'admin'),
            (v_a, 'f12_a', 'F12 A', 'user'),
            (v_b, 'f12_b', 'F12 B', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        insert into public.coin_wallets (season_key, user_id, available_balance, locked_balance)
        values (v_season, v_a, 2000, 0)
        on conflict on constraint coin_wallets_unique_user_season do update set available_balance = 2000
        returning id into v_wallet;

        select id into v_glove from public.coin_store_items where season_key = v_season and code = 'badge_goalkeeper_glove';
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Itens de futebol no catalogo da temporada ativa', 'e', '5',
            'g', (select count(*)::text from public.coin_store_items where season_key = v_season and unlock_achievement is not null
                  and code in ('badge_captain_armband', 'frame_golden_boot', 'card_shirt_10', 'badge_goalkeeper_glove', 'title_referee_whistle'))));

        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select string_agg(code || ':' || progress || '/' || goal, ' ' order by sort_order) into v_txt from public.get_achievements();
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Participante novo: tudo zerado', 'e',
            'challenges_won_3:0/3 exact_5:0/5 round_best_3:0/3 zero_zero_3:0/3 challenges_created_10:0/10', 'g', v_txt));
        begin
            perform * from public.purchase_coin_store_item(v_season, v_glove);
            v_txt := 'comprou (errado)';
        exception when others then
            v_txt := case when sqlerrm like 'Item bloqueado%Paredão%' then 'recusado' else 'erro: ' || sqlerrm end;
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Item bloqueado sem a conquista', 'e', 'recusado', 'g', v_txt));
        reset role;

        -- Dados: 3 jogos 0x0 cravados, 3 desafios vencidos, 2 vezes melhor da rodada
        insert into public.rounds (id, name, number, season_key) values ('f12_r1', 'F12 Rodada', 901, v_season);
        insert into public.matches (id, round_id, match_date, match_time, home_team, away_team, result, score_home, score_away) values
            ('f12_m1', 'f12_r1', v_past, '16:00', 'F12 A1', 'F12 B1', 'draw', 0, 0),
            ('f12_m2', 'f12_r1', v_past, '18:00', 'F12 A2', 'F12 B2', 'draw', 0, 0),
            ('f12_m3', 'f12_r1', v_past, '20:00', 'F12 A3', 'F12 B3', 'draw', 0, 0);
        insert into public.bets (user_id, legacy_user_id, match_id, pick, score_home, score_away) values
            (v_a, 'f12_a', 'f12_m1', 'draw', 0, 0), (v_a, 'f12_a', 'f12_m2', 'draw', 0, 0), (v_a, 'f12_a', 'f12_m3', 'draw', 0, 0);
        insert into public.coin_challenges (season_key, round_id, kind, challenger_id, opponent_id, stake, status, winner_id) values
            (v_season, 'f12_r1', 'round_duel', v_a, v_b, 10, 'settled', v_a),
            (v_season, 'f12_r1', 'round_duel', v_a, v_b, 10, 'settled', v_a),
            (v_season, 'f12_r1', 'round_duel', v_a, v_b, 10, 'settled', v_a),
            (v_season, 'f12_r1', 'round_duel', v_a, v_b, 10, 'canceled', null);
        insert into public.coin_transactions (wallet_id, season_key, user_id, transaction_type, amount, available_balance_after, locked_balance_after, reference_type, reference_id, description, metadata) values
            (v_wallet, v_season, v_a, 'round_reward', 1, 2000, 0, 'round_position', 'f12_x:position:1', 'Teste', '{"position": 1}'),
            (v_wallet, v_season, v_a, 'round_reward', 1, 2000, 0, 'round_position', 'f12_y:position:1', 'Teste', '{"position": 1}'),
            (v_wallet, v_season, v_a, 'round_reward', 1, 2000, 0, 'round_position', 'f12_z:position:2', 'Teste', '{"position": 2}');

        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select string_agg(code || ':' || progress || '/' || goal || ':' || case when unlocked then 'liberada' else 'bloqueada' end, ' ' order by sort_order)
        into v_txt from public.get_achievements();
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Progresso calculado pelo sistema', 'e',
            'challenges_won_3:3/3:liberada exact_5:3/5:bloqueada round_best_3:2/3:bloqueada zero_zero_3:3/3:liberada challenges_created_10:3/10:bloqueada',
            'g', v_txt));

        perform * from public.purchase_coin_store_item(v_season, v_glove);
        reset role;
        select available_balance::text into v_txt from public.coin_wallets where id = v_wallet;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'Com a conquista, compra a Luva (250)', 'e', '1750', 'g', v_txt));

        -- Outro participante pode ver as conquistas de A (vitrine)
        perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select count(*)::text into v_txt from public.get_achievements(v_a) where unlocked;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'Conquistas de A visiveis para B', 'e', '2', 'g', v_txt));

        -- Nova temporada copia a regra de desbloqueio
        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        perform public.create_season('2094');
        select coalesce(unlock_achievement, '(nenhuma)') into v_txt from public.coin_store_items where season_key = '2094' and code = 'badge_goalkeeper_glove';
        r := r || jsonb_build_array(jsonb_build_object('o', 7, 't', 'Temporada nova copia a conquista do item', 'e', 'zero_zero_3', 'g', v_txt));

        raise sqlstate 'FAS12';
    exception
        when sqlstate 'FAS12' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into fase12_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into fase12_resultado
select 8, 'Permissao: anon NAO le conquistas', 'false',
       has_function_privilege('anon', 'public.get_achievements(uuid)', 'execute')::text
union all
select 9, 'Permissao: participante NAO chama has_achievement direto', 'false',
       has_function_privilege('authenticated', 'public.has_achievement(uuid, text)', 'execute')::text
union all
select 10, 'Dados de teste removidos', '0',
       ((select count(*) from public.seasons where key = '2094')
        + (select count(*) from public.rounds where id = 'f12_r1')
        + (select count(*) from auth.users where email like 'f12_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from fase12_resultado
order by ordem;
