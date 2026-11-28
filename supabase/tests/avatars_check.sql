-- Bolao WDD 2027 - Avatares: verificacao (somente DEV)
-- Rode DEPOIS da migration 20261201100000_avatars.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado.

drop table if exists pg_temp.avatars_resultado;
create temp table avatars_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_season text := public.current_season_key();
    v_avatar uuid;
    v_owned uuid;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_a, 'av_a@teste.local', 'authenticated', 'authenticated'),
            (v_b, 'av_b@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_a, 'av_a', 'AV A', 'user'),
            (v_b, 'av_b', 'AV B', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        -- A escolhe o time; B ve
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.set_favorite_team('  Vasco  ');
        reset role;
        perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select favorite_team into v_txt from public.get_favorite_teams() where user_id = v_a;
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Time do coracao salvo e visivel para todos', 'e', 'Vasco', 'g', v_txt));

        -- B tenta mudar o time de A direto na tabela (nao pode)
        update public.profiles set favorite_team = 'Flamengo' where id = v_a;
        reset role;
        select favorite_team into v_txt from public.profiles where id = v_a;
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Outro participante NAO muda o time de A', 'e', 'Vasco', 'g', v_txt));

        -- A limpa o time
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.set_favorite_team('');
        reset role;
        select coalesce(favorite_team, '(nenhum)') into v_txt from public.profiles where id = v_a;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Limpar volta para as iniciais', 'e', '(nenhum)', 'g', v_txt));

        -- Avatares no catalogo e equipar no novo espaco
        select count(*)::text into v_txt from public.coin_store_items where season_key = v_season and item_type = 'profile_avatar';
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Dois avatares no catalogo da temporada ativa', 'e', '2', 'g', v_txt));

        select id into v_avatar from public.coin_store_items where season_key = v_season and code = 'avatar_golden_ball';
        insert into public.coin_user_items (season_key, user_id, item_id) values (v_season, v_a, v_avatar) returning id into v_owned;
        set local role authenticated;
        perform * from public.equip_store_item(v_owned);
        select string_agg(item_type || ':' || code, ',') into v_txt from public.get_equipped_cosmetics() where user_id = v_a;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'Avatar equipado aparece para todos', 'e', 'profile_avatar:avatar_golden_ball', 'g', v_txt));

        raise sqlstate 'AVATR';
    exception
        when sqlstate 'AVATR' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into avatars_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into avatars_resultado
select 6, 'Permissao: anon NAO escolhe time', 'false',
       has_function_privilege('anon', 'public.set_favorite_team(text)', 'execute')::text
union all
select 7, 'Dados de teste removidos', '0',
       (select count(*)::text from auth.users where email like 'av_%@teste.local');

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from avatars_resultado
order by ordem;
