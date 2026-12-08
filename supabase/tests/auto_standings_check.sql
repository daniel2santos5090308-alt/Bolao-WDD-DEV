-- Bolao WDD 2027 - Classificacao automatica: verificacao (somente DEV)
-- Rode DEPOIS da migration 20261202100000_auto_standings.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado.
--
-- Temporada 2093: Alfa 2x0 Beta, Gama 1x1 Delta, Beta 1x0 Gama, Delta 0x3 Alfa
--   -> Alfa 6 pts, Beta 3, Gama 1 (saldo -1), Delta 1 (saldo -3).
-- Temporada 2092 (confronto direto): Meio 1x0 Xis, Xis 2x1 Abc, Abc 1x0 Meio
--   -> todos com 3 pts, 1 vitoria e saldo 0; Xis e Abc com 2 gols pro.
--   Xis venceu Abc: Xis 1o, Abc 2o (pela ordem alfabetica seria o contrario), Meio 3o.

drop table if exists pg_temp.auto_standings_resultado;
create temp table auto_standings_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_admin uuid := gen_random_uuid();
    v_user uuid := gen_random_uuid();
    v_past date := ((now() at time zone 'America/Sao_Paulo') - interval '3 days')::date;
    v_future date := ((now() at time zone 'America/Sao_Paulo') + interval '3 days')::date;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_admin, 'as_admin@teste.local', 'authenticated', 'authenticated'),
            (v_user, 'as_user@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_admin, 'as_admin', 'AS Admin', 'admin'),
            (v_user, 'as_user', 'AS User', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        insert into public.seasons (key, name, is_active) values ('2093', 'Teste 2093', false), ('2092', 'Teste 2092', false);
        insert into public.rounds (id, name, number, season_key) values
            ('as_r1', 'AS R1', 1, '2093'), ('as_r2', 'AS R2', 2, '2093'), ('as_r3', 'AS R3', 3, '2093'),
            ('as_h1', 'AS H1', 1, '2092');
        insert into public.matches (id, round_id, match_date, match_time, home_team, away_team, result, score_home, score_away) values
            ('as_m1', 'as_r1', v_past, '16:00', 'AS Alfa', 'AS Beta', 'home', 2, 0),
            ('as_m2', 'as_r1', v_past, '18:00', 'AS Gama', 'AS Delta', 'draw', 1, 1),
            ('as_m3', 'as_r2', v_past, '16:00', 'AS Beta', 'AS Gama', 'home', 1, 0),
            ('as_m4', 'as_r2', v_past, '18:00', 'AS Delta', 'AS Alfa', 'away', 0, 3),
            ('as_m5', 'as_r3', v_future, '16:00', 'AS Alfa', 'AS Gama', null, null, null),
            ('as_h1', 'as_h1', v_past, '16:00', 'H Meio', 'H Xis', 'home', 1, 0),
            ('as_h2', 'as_h1', v_past, '17:00', 'H Xis', 'H Abc', 'home', 2, 1),
            ('as_h3', 'as_h1', v_past, '18:00', 'H Abc', 'H Meio', 'home', 1, 0);

        select string_agg(team || ':' || points, ' ' order by position) into v_txt from public.standings where season_key = '2093';
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Tabela calculada pelos jogos encerrados', 'e', 'AS Alfa:6 AS Beta:3 AS Gama:1 AS Delta:1', 'g', v_txt));

        select played || '/' || wins || '/' || draws || '/' || losses || '/' || goals_for || '/' || goals_against || '/' || goal_diff into v_txt
        from public.standings where season_key = '2093' and team = 'AS Delta';
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Colunas (J/V/E/D/GP/GC/SG) de Delta', 'e', '2/0/1/1/1/4/-3', 'g', v_txt));

        select string_agg(team, ' ' order by position) into v_txt from public.standings where season_key = '2092';
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Confronto direto desempata (antes da ordem alfabetica)', 'e', 'H Xis H Abc H Meio', 'g', v_txt));

        -- Placar lancado depois: recalcula sozinho
        update public.matches set result = 'away', score_home = 0, score_away = 1 where id = 'as_m5';
        select team || ':' || points || ':' || played into v_txt from public.standings where season_key = '2093' and position = 2;
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Placar lancado recalcula (Gama sobe com a vitoria)', 'e', 'AS Gama:4:3', 'g', v_txt));

        -- Modo manual: nada e recalculado
        perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
        set local role authenticated;
        begin
            perform public.set_standings_mode('2093', 'manual');
            v_txt := 'mudou (errado)';
        exception when others then
            v_txt := 'recusado';
        end;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'Participante NAO muda o modo', 'e', 'recusado', 'g', v_txt));

        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.set_standings_mode('2093', 'manual');
        reset role;
        update public.matches set score_home = 5 where id = 'as_m2';
        select team || ':' || points into v_txt from public.standings where season_key = '2093' and position = 4;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'Modo manual: placar nao mexe na tabela', 'e', 'AS Delta:1', 'g', v_txt));

        -- Volta para automatico: recalcula na hora (Gama 5x1 Delta agora)
        set local role authenticated;
        perform public.set_standings_mode('2093', 'auto');
        reset role;
        -- Gama e Alfa: 6 pts, 2 vitorias, saldo +4; Gama tem mais gols pro (6 x 5)
        select string_agg(team || ':' || points, ' ' order by position) into v_txt from public.standings where season_key = '2093' and position <= 2;
        r := r || jsonb_build_array(jsonb_build_object('o', 7, 't', 'Voltar para automatico recalcula (gols pro desempata)', 'e', 'AS Gama:6 AS Alfa:6', 'g', v_txt));

        raise sqlstate 'AUTST';
    exception
        when sqlstate 'AUTST' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into auto_standings_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into auto_standings_resultado
select 8, 'Permissao: participante NAO executa o recalculo direto', 'false',
       has_function_privilege('authenticated', 'public.refresh_auto_standings(text)', 'execute')::text
union all
select 9, 'Dados de teste removidos', '0',
       ((select count(*) from public.seasons where key in ('2092', '2093'))
        + (select count(*) from auth.users where email like 'as_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from auto_standings_resultado
order by ordem;
