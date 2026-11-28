-- Bolao WDD 2027 - Fase 11: verificacao dos desafios (somente DEV)
-- Rode DEPOIS da migration 20261127100000_challenges.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado:
-- temporada 2095, usuarios f11_*, rodadas, jogos, apostas e desafios sao
-- desfeitos no final, e a temporada ativa continua a mesma.
--
-- Cenario (bonus de boas-vindas 1000 para A, B e C):
--   #1 A x B duelo de rodada, 300 -> B aceita. A crava tudo, B erra tudo: A ganha.
--   #2 A x C "termino em 1o", 100 -> C recusa.   #3 A x C duelo, 50 -> A cancela.
--   #4 B x C duelo no jogo bonus, 200 -> C aceita. C crava o bonus, B passa longe: C ganha.
--   #5 A x C duelo, 20 -> ninguem responde: expira ao processar a rodada.
--   #6 A x C duelo no jogo bonus, 30 -> C aceita. Os dois cravam o bonus: empate, devolve.
--   Saldo liquido dos desafios: A +300, B -500, C +200 (soma zero).

drop table if exists pg_temp.fase11_resultado;
create temp table fase11_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_admin uuid := gen_random_uuid();
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_c uuid := gen_random_uuid();
    v_before text := public.current_season_key();
    v_future date := ((now() at time zone 'America/Sao_Paulo') + interval '2 days')::date;
    v_c1 uuid; v_c2 uuid; v_c3 uuid; v_c4 uuid; v_c5 uuid; v_c6 uuid;
    r jsonb := '[]'::jsonb;
    v_txt text;

    -- Resultado de uma chamada que pode ser recusada
    v_err text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_admin, 'f11_admin@teste.local', 'authenticated', 'authenticated'),
            (v_a, 'f11_a@teste.local', 'authenticated', 'authenticated'),
            (v_b, 'f11_b@teste.local', 'authenticated', 'authenticated'),
            (v_c, 'f11_c@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_admin, 'f11_admin', 'F11 Admin', 'admin'),
            (v_a, 'f11_a', 'F11 A', 'user'),
            (v_b, 'f11_b', 'F11 B', 'user'),
            (v_c, 'f11_c', 'F11 C', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        -- Temporada de teste com bonus 1000, uma rodada aberta e uma ja comecada
        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        perform public.create_season('2095');
        update public.coin_settings set initial_balance = 1000 where season_key = '2095';
        perform public.activate_season('2095');

        insert into public.rounds (id, name, number, season_key) values
            ('f11_r1', 'F11 Rodada 1', 1, '2095'),
            ('f11_r0', 'F11 Rodada 0', 0, '2095');
        insert into public.matches (id, round_id, match_date, match_time, home_team, away_team, is_bonus) values
            ('f11_m1', 'f11_r1', v_future, '16:00', 'F11 Casa', 'F11 Fora', false),
            ('f11_m2', 'f11_r1', v_future, '18:00', 'F11 Bonus Casa', 'F11 Bonus Fora', true),
            ('f11_m0', 'f11_r0', ((now() at time zone 'America/Sao_Paulo') - interval '1 day')::date, '16:00', 'F11 X', 'F11 Y', false);

        -- A cria #1 contra B
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select id into v_c1 from public.create_challenge('round_duel', v_b, 'f11_r1', 300);

        begin perform public.create_challenge('round_duel', v_c, 'f11_r1', 250); v_err := 'aceitou (errado)';
        exception when others then v_err := case when sqlerrm like '%até 30%%' then 'recusado' else 'erro: ' || sqlerrm end; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Teto de 30% do saldo disponivel', 'e', 'recusado', 'g', v_err));

        select id into v_c2 from public.create_challenge('round_first', v_c, 'f11_r1', 100);
        select id into v_c3 from public.create_challenge('round_duel', v_c, 'f11_r1', 50);

        begin perform public.create_challenge('bonus_duel', v_b, 'f11_r1', 10); v_err := 'aceitou (errado)';
        exception when others then v_err := case when sqlerrm like '%Limite de 3%' then 'recusado' else 'erro: ' || sqlerrm end; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Limite de 3 desafios abertos por rodada', 'e', 'recusado', 'g', v_err));

        begin perform public.create_challenge('round_duel', v_a, 'f11_r1', 10); v_err := 'aceitou (errado)';
        exception when others then v_err := 'recusado'; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Nao desafia a si mesmo', 'e', 'recusado', 'g', v_err));

        begin perform public.create_challenge('round_duel', v_b, 'f11_r0', 10); v_err := 'aceitou (errado)';
        exception when others then v_err := case when sqlerrm like '%já fecharam%' then 'recusado' else 'erro: ' || sqlerrm end; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Rodada ja comecada nao aceita desafio', 'e', 'recusado', 'g', v_err));

        perform public.cancel_challenge(v_c3);
        reset role;

        select available_balance || '/' || locked_balance into v_txt from public.coin_wallets where season_key = '2095' and user_id = v_a;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'A: 300 + 100 bloqueados, 50 do cancelado devolvidos', 'e', '600/400', 'g', v_txt));

        -- B aceita #1; A nao pode responder por B
        perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.respond_challenge(v_c1, true);
        select id into v_c4 from public.create_challenge('bonus_duel', v_c, 'f11_r1', 200);
        reset role;

        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        begin perform public.respond_challenge(v_c4, true); v_err := 'aceitou (errado)';
        exception when others then v_err := 'recusado'; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'So o desafiado responde', 'e', 'recusado', 'g', v_err));
        select id into v_c5 from public.create_challenge('round_duel', v_c, 'f11_r1', 20);
        reset role;

        -- C recusa #2 e aceita #4
        perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.respond_challenge(v_c2, false);
        perform public.respond_challenge(v_c4, true);
        reset role;

        -- Com o #2 recusado, A volta a ter vaga e cria #6; C aceita
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select id into v_c6 from public.create_challenge('bonus_duel', v_c, 'f11_r1', 30);
        reset role;
        perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.respond_challenge(v_c6, true);
        reset role;

        select string_agg(c.status, ',' order by x.n) into v_txt
        from (values (1, v_c1), (2, v_c2), (3, v_c3), (4, v_c4), (5, v_c5), (6, v_c6)) x(n, id)
        join public.coin_challenges c on c.id = x.id;
        r := r || jsonb_build_array(jsonb_build_object('o', 7, 't', 'Situacoes antes da rodada', 'e', 'accepted,declined,canceled,accepted,pending,accepted', 'g', v_txt));

        -- Admin nao participa
        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        begin perform public.create_challenge('round_duel', v_a, 'f11_r1', 10); v_err := 'aceitou (errado)';
        exception when others then v_err := 'recusado'; end;
        r := r || jsonb_build_array(jsonb_build_object('o', 8, 't', 'Admin nao participa', 'e', 'recusado', 'g', v_err));

        -- Palpites (direto no banco) e resultado: m1 2x1, bonus m2 1x1
        insert into public.bets (user_id, legacy_user_id, match_id, pick, score_home, score_away) values
            (v_a, 'f11_a', 'f11_m1', 'home', 2, 1), (v_a, 'f11_a', 'f11_m2', 'draw', 1, 1),
            (v_b, 'f11_b', 'f11_m1', 'away', 0, 3), (v_b, 'f11_b', 'f11_m2', 'home', 4, 0),
            (v_c, 'f11_c', 'f11_m1', 'home', 1, 0), (v_c, 'f11_c', 'f11_m2', 'draw', 1, 1);
        update public.matches set result = 'home', score_home = 2, score_away = 1 where id = 'f11_m1';
        update public.matches set result = 'draw', score_home = 1, score_away = 1 where id = 'f11_m2';

        -- Admin processa a rodada -> desafios liquidados automaticamente
        perform * from public.process_round_coin_rewards('f11_r1', '2095');

        select string_agg(c.status || coalesce(':' || p.username, ''), ',' order by x.n) into v_txt
        from (values (1, v_c1), (2, v_c2), (3, v_c3), (4, v_c4), (5, v_c5), (6, v_c6)) x(n, id)
        join public.coin_challenges c on c.id = x.id
        left join public.profiles p on p.id = c.winner_id;
        r := r || jsonb_build_array(jsonb_build_object('o', 9, 't', 'Liquidacao: vencedores e expirado', 'e',
            'settled:f11_a,declined,canceled,settled:f11_c,expired,void', 'g', v_txt));

        select string_agg(p.username || '=' || (cw.available_balance + cw.locked_balance - 1000 - coalesce((
                    select sum(ct.amount) from public.coin_transactions ct
                    where ct.wallet_id = cw.id and ct.transaction_type in ('round_reward', 'bonus_reward', 'full_round_reward')), 0)),
                ' ' order by p.username) into v_txt
        from public.coin_wallets cw join public.profiles p on p.id = cw.user_id
        where cw.season_key = '2095' and cw.user_id in (v_a, v_b, v_c);
        r := r || jsonb_build_array(jsonb_build_object('o', 10, 't', 'Saldo liquido dos desafios (soma zero)', 'e', 'f11_a=300 f11_b=-500 f11_c=200', 'g', v_txt));

        select coalesce(sum(locked_balance), 0)::text into v_txt from public.coin_wallets where season_key = '2095' and user_id in (v_a, v_b, v_c);
        r := r || jsonb_build_array(jsonb_build_object('o', 11, 't', 'Nada fica bloqueado depois da rodada', 'e', '0', 'g', v_txt));

        select string_agg(ct.transaction_type || ':' || ct.amount, ' ' order by ct.transaction_type, ct.amount) into v_txt
        from public.coin_transactions ct where ct.user_id = v_b and ct.transaction_type like 'challenge_%';
        r := r || jsonb_build_array(jsonb_build_object('o', 12, 't', 'Extrato de B', 'e',
            'challenge_lock:-300 challenge_lock:-200 challenge_loss:-300 challenge_loss:-200', 'g', v_txt));

        raise sqlstate 'FAS11';
    exception
        when sqlstate 'FAS11' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    r := r || jsonb_build_array(jsonb_build_object('o', 13, 't', 'Temporada ativa continua a mesma',
        'e', coalesce(v_before, '(nenhuma)'), 'g', coalesce(public.current_season_key(), '(nenhuma)')));

    insert into fase11_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into fase11_resultado
select 14, 'Permissao: participante NAO liquida desafios', 'false',
       has_function_privilege('authenticated', 'public.settle_round_challenges(text)', 'execute')::text
union all
select 15, 'Permissao: anon NAO cria desafio', 'false',
       has_function_privilege('anon', 'public.create_challenge(text, uuid, text, integer)', 'execute')::text
union all
select 16, 'Dados de teste removidos', '0',
       ((select count(*) from public.seasons where key = '2095')
        + (select count(*) from auth.users where email like 'f11_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from fase11_resultado
order by ordem;
