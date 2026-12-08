-- Bolao WDD 2027 - Galeria de campeoes: verificacao (somente DEV)
-- Rode DEPOIS da migration 20261208100000_season_champions.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado:
-- temporadas 2090/2091 e usuarios ch_* sao desfeitos no final,
-- e a temporada ativa continua a mesma.
--
-- Temporada 2090: jogo 1 termina 2x1, jogo 2 termina 1x1.
--   A: 2x1 (exato) e 0x1 (erro)      -> 1 exato
--   B: 1x0 (resultado) e 1x1 (exato) -> 1 exato + 1 resultado  (campeao)
--   C: 0x0 (erro) e 2x2 (resultado)  -> 1 resultado
--   D: sem palpite                   -> fora do podio
-- Podio esperado: B, A, C.

drop table if exists pg_temp.champions_resultado;
create temp table champions_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_admin uuid := gen_random_uuid();
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_c uuid := gen_random_uuid();
    v_d uuid := gen_random_uuid();
    v_past date := ((now() at time zone 'America/Sao_Paulo') - interval '3 days')::date;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_admin, 'ch_admin@teste.local', 'authenticated', 'authenticated'),
            (v_a, 'ch_a@teste.local', 'authenticated', 'authenticated'),
            (v_b, 'ch_b@teste.local', 'authenticated', 'authenticated'),
            (v_c, 'ch_c@teste.local', 'authenticated', 'authenticated'),
            (v_d, 'ch_d@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_admin, 'ch_admin', 'CH Admin', 'admin'),
            (v_a, 'ch_a', 'CH A', 'user'),
            (v_b, 'ch_b', 'CH B', 'user'),
            (v_c, 'ch_c', 'CH C', 'user'),
            (v_d, 'ch_d', 'CH D', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        perform public.create_season('2090');
        perform public.create_season('2091');
        perform public.activate_season('2090');

        insert into public.rounds (id, name, number, season_key) values ('ch_r1', 'CH R1', 1, '2090');
        insert into public.matches (id, round_id, match_date, match_time, home_team, away_team, is_bonus, result, score_home, score_away) values
            ('ch_m1', 'ch_r1', v_past, '16:00', 'CH Casa', 'CH Fora', false, 'home', 2, 1),
            ('ch_m2', 'ch_r1', v_past, '18:00', 'CH Outro', 'CH Time', false, 'draw', 1, 1);
        insert into public.bets (user_id, legacy_user_id, match_id, pick, score_home, score_away) values
            (v_a, 'ch_a', 'ch_m1', 'home', 2, 1), (v_a, 'ch_a', 'ch_m2', 'away', 0, 1),
            (v_b, 'ch_b', 'ch_m1', 'home', 1, 0), (v_b, 'ch_b', 'ch_m2', 'draw', 1, 1),
            (v_c, 'ch_c', 'ch_m1', 'draw', 0, 0), (v_c, 'ch_c', 'ch_m2', 'draw', 2, 2);

        -- Ativar a 2091 encerra a 2090 e grava o podio
        perform public.activate_season('2091');

        select string_agg(player_name || ':' || "position", ' ' order by "position") into v_txt
        from public.season_champions where season_key = '2090';
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Encerrar a temporada grava o podio', 'e', 'CH B:1 CH A:2 CH C:3', 'g', v_txt));

        select exact_hits || '/' || near_misses || '/' || bets_count || '/' || (user_id = v_b)::text into v_txt
        from public.season_champions where season_key = '2090' and "position" = 1;
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Campeao: exatos/resultados/palpites/perfil ligado', 'e', '1/1/2/true', 'g', v_txt));

        select count(*)::text into v_txt from public.season_champions where season_key = '2090' and user_id = v_d;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Quem nao pontuou fica fora do podio', 'e', '0', 'g', v_txt));

        -- Podio gravado a mao (temporada arquivada) nao e apagado por ranking vazio
        insert into public.season_champions (season_key, "position", player_name, points) values ('2091', 1, 'CH Arquivo', 100);
        perform public.activate_season('2090');
        select string_agg(player_name, ' ') into v_txt from public.season_champions where season_key = '2091';
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Ranking vazio nao apaga podio ja gravado', 'e', 'CH Arquivo', 'g', v_txt));

        -- Participante le a galeria, mas nao grava
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select count(*)::text into v_txt from public.season_champions where season_key = '2090';
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'Participante ve a galeria', 'e', '3', 'g', v_txt));
        begin
            insert into public.season_champions (season_key, "position", player_name, points) values ('2090', 1, 'CH Fraude', 999);
            v_txt := 'gravou (errado)';
        exception when others then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'Participante NAO grava na galeria', 'e', 'recusado', 'g', v_txt));
        reset role;

        raise sqlstate 'CHAMP';
    exception
        when sqlstate 'CHAMP' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into champions_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into champions_resultado
select 7, 'Permissao: participante NAO grava o podio direto', 'false',
       has_function_privilege('authenticated', 'public.record_season_podium(text)', 'execute')::text
union all
select 8, 'Dados de teste removidos', '0',
       ((select count(*) from public.seasons where key in ('2090', '2091'))
        + (select count(*) from auth.users where email like 'ch_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from champions_resultado
order by ordem;
