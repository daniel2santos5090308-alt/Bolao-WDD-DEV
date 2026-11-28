-- Bolao WDD 2027 - Fase 14: verificacao do admin da loja (somente DEV)
-- Rode DEPOIS da migration 20261130100000_store_admin.sql.
-- Rode o arquivo INTEIRO. Nao precisa editar nada. Nada fica gravado.

drop table if exists pg_temp.fase14_resultado;
create temp table fase14_resultado (ordem int, teste text, esperado text, obtido text);

do $$
declare
    v_admin uuid := gen_random_uuid();
    v_user uuid := gen_random_uuid();
    v_season text := public.current_season_key();
    v_item uuid;
    v_before timestamptz;
    r jsonb := '[]'::jsonb;
    v_txt text;
begin
    begin
        insert into auth.users (id, email, aud, role) values
            (v_admin, 'f14_admin@teste.local', 'authenticated', 'authenticated'),
            (v_user, 'f14_user@teste.local', 'authenticated', 'authenticated');
        insert into public.profiles (id, username, name, role) values
            (v_admin, 'f14_admin', 'F14 Admin', 'admin'),
            (v_user, 'f14_user', 'F14 User', 'user')
        on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role;

        -- Admin cria e edita um item pela tabela (como a tela faz)
        perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
        set local role authenticated;
        insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement)
        values (v_season, 'f14_trofeu', 'Troféu F14', 'Teste', 'profile_badge', 120, 'lendario', '#f2c14e', true, 500, 'exact_5')
        returning id, updated_at into v_item, v_before;
        update public.coin_store_items set price = 150, is_active = false where id = v_item;
        reset role;
        select price || '/' || is_active || '/' || (updated_at >= v_before) into v_txt from public.coin_store_items where id = v_item;
        r := r || jsonb_build_array(jsonb_build_object('o', 1, 't', 'Admin cria e edita item (preco, ativo, updated_at)', 'e', '150/false/true', 'g', v_txt));

        -- Participante nao mexe no catalogo
        perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
        set local role authenticated;
        begin
            insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity)
            values (v_season, 'f14_hack', 'Hack', 'Teste', 'profile_badge', 0, 'comum');
            v_txt := 'criou (errado)';
        exception when others then
            v_txt := 'recusado';
        end;
        update public.coin_store_items set price = 0 where id = v_item;
        reset role;
        r := r || jsonb_build_array(jsonb_build_object('o', 2, 't', 'Participante NAO cria item', 'e', 'recusado', 'g', v_txt));
        select price::text into v_txt from public.coin_store_items where id = v_item;
        r := r || jsonb_build_array(jsonb_build_object('o', 3, 't', 'Participante NAO altera preco', 'e', '150', 'g', v_txt));

        -- Regras de dados
        begin
            insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity)
            values (v_season, 'f14_tipo', 'Tipo', 'Teste', 'avatar_hat', 10, 'comum');
            v_txt := 'aceitou (errado)';
        exception when check_violation then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 4, 't', 'Espaco desconhecido recusado', 'e', 'recusado', 'g', v_txt));

        begin
            insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity)
            values (v_season, 'F14 Codigo', 'Codigo', 'Teste', 'profile_badge', 10, 'comum');
            v_txt := 'aceitou (errado)';
        exception when check_violation then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 5, 't', 'Codigo fora do padrao recusado', 'e', 'recusado', 'g', v_txt));

        begin
            insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity)
            values (v_season, 'f14_raridade', 'Raridade', 'Teste', 'profile_badge', 10, 'mitico');
            v_txt := 'aceitou (errado)';
        exception when check_violation then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 6, 't', 'Raridade desconhecida recusada', 'e', 'recusado', 'g', v_txt));

        -- Item comprado nao pode ser apagado (so desativado)
        insert into public.coin_user_items (season_key, user_id, item_id) values (v_season, v_user, v_item);
        begin
            delete from public.coin_store_items where id = v_item;
            v_txt := 'apagou (errado)';
        exception when foreign_key_violation then
            v_txt := 'recusado';
        end;
        r := r || jsonb_build_array(jsonb_build_object('o', 7, 't', 'Item comprado nao pode ser apagado', 'e', 'recusado', 'g', v_txt));

        raise sqlstate 'FAS14';
    exception
        when sqlstate 'FAS14' then
            null;
    end;

    perform set_config('request.jwt.claims', '{}', true);
    insert into fase14_resultado
    select (x->>'o')::int, x->>'t', x->>'e', coalesce(x->>'g', '(vazio)')
    from jsonb_array_elements(r) x;
end $$;

insert into fase14_resultado
select 8, 'Bucket de imagens publico (onde o Storage existe)',
       case when to_regclass('storage.buckets') is null then 'sem storage' else 'true' end,
       case when to_regclass('storage.buckets') is null then 'sem storage'
            else coalesce((select public::text from storage.buckets where id = 'store-items'), 'ausente') end
union all
select 9, 'Dados de teste removidos', '0',
       ((select count(*) from public.coin_store_items where code like 'f14_%')
        + (select count(*) from auth.users where email like 'f14_%@teste.local'))::text;

select ordem, teste, esperado, obtido,
       case when esperado = obtido then 'OK' else 'FALHOU' end as status
from fase14_resultado
order by ordem;
