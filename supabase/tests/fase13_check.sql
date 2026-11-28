-- Bolao WDD 2027 - Fase 13: verificacao de equipar itens (somente DEV)
-- Rode DEPOIS da migration 20261129100000_equip_items.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado.
--
-- Cenario: A tem dois selos e uma moldura (itens de teste f13_*). Equipa o
-- selo 1, depois o selo 2 (o 1 sai: um por espaco) e a moldura (outro espaco).

drop table if exists pg_temp.fase13_resultado;
create temp table fase13_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_a uuid := gen_random_uuid();
    v_b uuid := gen_random_uuid();
    v_season text := public.current_season_key();
    v_badge1 uuid; v_badge2 uuid; v_frame uuid;
    v_own_badge1 uuid; v_own_badge2 uuid; v_own_frame uuid;
    v_v1 bigint; v_v2 bigint;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_a, 'f13_a@teste.local', 'authenticated', 'authenticated'),
            (v_b, 'f13_b@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_a, 'f13_a', 'F13 A', 'user'),
            (v_b, 'f13_b', 'F13 B', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order) values
            (v_season, 'f13_badge1', 'Selo F13 Um', 'Teste', 'profile_badge', 1, 'comum', '#111111', true, 991),
            (v_season, 'f13_badge2', 'Selo F13 Dois', 'Teste', 'profile_badge', 1, 'comum', '#222222', true, 992),
            (v_season, 'f13_frame', 'Moldura F13', 'Teste', 'profile_frame', 1, 'comum', '#333333', true, 993);
        select id into v_badge1 from public.coin_store_items where season_key = v_season and code = 'f13_badge1';
        select id into v_badge2 from public.coin_store_items where season_key = v_season and code = 'f13_badge2';
        select id into v_frame from public.coin_store_items where season_key = v_season and code = 'f13_frame';

        insert into public.coin_user_items (season_key, user_id, item_id) values (v_season, v_a, v_badge1) returning id into v_own_badge1;
        insert into public.coin_user_items (season_key, user_id, item_id) values (v_season, v_a, v_badge2) returning id into v_own_badge2;
        insert into public.coin_user_items (season_key, user_id, item_id) values (v_season, v_a, v_frame) returning id into v_own_frame;

        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform * from public.equip_store_item(v_own_badge1);
        reset role;
        select version into v_v1 from public.app_meta where id = 1;
        set local role authenticated;
        perform * from public.equip_store_item(v_own_badge2);
        perform * from public.equip_store_item(v_own_frame);
        reset role;
        select version into v_v2 from public.app_meta where id = 1;

        select string_agg(i.code, ',' order by i.code) into v_txt
        from public.coin_user_items cui join public.coin_store_items i on i.id = cui.item_id
        where cui.user_id = v_a and cui.is_equipped;
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Um item por espaco: selo 2 tirou o selo 1; moldura em outro espaco', 'e', 'f13_badge2,f13_frame', 'g', v_txt));
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Equipar sobe o carimbo de versao', 'e', 'subiu',
            'g', case when v_v2 > v_v1 then 'subiu' else 'nao mudou' end));

        -- B ve o que A esta usando, mas nao mexe nos itens de A
        perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select string_agg(item_type || ':' || code, ',' order by item_type) into v_txt from public.get_equipped_cosmetics() where user_id = v_a;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Todos veem o que A usa', 'e', 'profile_badge:f13_badge2,profile_frame:f13_frame', 'g', v_txt));
        begin
            perform * from public.equip_store_item(v_own_badge1);
            v_txt := 'equipou (errado)';
        exception when others then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'B nao equipa item de A', 'e', 'recusado', 'g', v_txt));
        update public.coin_user_items set is_equipped = false where id = v_own_badge2;
        reset role;
        select is_equipped::text into v_txt from public.coin_user_items where id = v_own_badge2;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'B nao altera inventario de A direto na tabela', 'e', 'true', 'g', v_txt));

        -- A remove o selo
        perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
        set local role authenticated;
        perform public.unequip_store_item(v_own_badge2);
        select count(*)::text into v_txt from public.get_equipped_cosmetics() where user_id = v_a;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'Remover tira o selo e mantem a moldura', 'e', '1', 'g', v_txt));

        -- Conta desativada some do visual dos outros
        update public.profiles set active = false where id = v_a;
        perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
        set local role authenticated;
        select count(*)::text into v_txt from public.get_equipped_cosmetics() where user_id = v_a;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 7, 't', 'Conta desativada nao aparece', 'e', '0', 'g', v_txt));

        raise sqlstate 'FAS13';
    exception
        when sqlstate 'FAS13' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into fase13_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into fase13_resultado
select 8, 'Permissao: anon NAO le os itens equipados', 'false',
       has_function_privilege('anon', 'public.get_equipped_cosmetics()', 'execute')::text
union all
select 9, 'Dados de teste removidos', '0',
       ((select count(*) from public.coin_store_items where code like 'f13_%')
        + (select count(*) from auth.users where email like 'f13_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from fase13_resultado
order by ordem;
