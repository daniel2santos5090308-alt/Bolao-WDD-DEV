-- Bolao WDD 2027 - Fase 13: equipar itens e personalizar o perfil
--
-- Espacos (pelo item_type do item): profile_frame (moldura no avatar),
-- profile_badge (selo ao lado do nome), profile_title (titulo embaixo do nome)
-- e match_card_skin (visual dos proprios cards de jogo). Um item equipado por
-- espaco: equipar um item tira o anterior do mesmo espaco.
-- Todos veem o que cada participante esta usando (uma leitura para todos).

begin;

-- Equipar: so o dono, so item dele; tira o anterior do mesmo espaco
create or replace function public.equip_store_item(p_user_item_id uuid)
returns table (user_item_id uuid, item_type text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
    v_me uuid := auth.uid();
    v_owned public.coin_user_items%rowtype;
    v_type text;
begin
    if v_me is null then
        raise exception 'Usuário não autenticado';
    end if;

    select * into v_owned from public.coin_user_items cui where cui.id = p_user_item_id for update;
    if not found or v_owned.user_id <> v_me then
        raise exception 'Item não encontrado no seu inventário';
    end if;

    select i.item_type into v_type from public.coin_store_items i where i.id = v_owned.item_id;
    if v_type not in ('profile_frame', 'profile_badge', 'profile_title', 'match_card_skin') then
        raise exception 'Este item não pode ser usado';
    end if;

    update public.coin_user_items cui
    set is_equipped = false, updated_at = now()
    from public.coin_store_items i
    where i.id = cui.item_id and cui.user_id = v_me and cui.is_equipped and i.item_type = v_type and cui.id <> v_owned.id;

    update public.coin_user_items set is_equipped = true, updated_at = now() where id = v_owned.id;

    return query select v_owned.id, v_type;
end;
$$;

create or replace function public.unequip_store_item(p_user_item_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        raise exception 'Usuário não autenticado';
    end if;
    update public.coin_user_items
    set is_equipped = false, updated_at = now()
    where id = p_user_item_id and user_id = auth.uid();
    if not found then
        raise exception 'Item não encontrado no seu inventário';
    end if;
end;
$$;

-- O que cada participante ativo esta usando (para ranking, desafios e perfil)
create or replace function public.get_equipped_cosmetics()
returns table (
    user_id uuid,
    item_type text,
    code text,
    name text,
    preview_value text,
    rarity text
)
language sql
stable
security definer
set search_path = public
as $$
    select cui.user_id, i.item_type, i.code, i.name, i.preview_value, i.rarity
    from public.coin_user_items cui
    join public.coin_store_items i on i.id = cui.item_id
    join public.profiles p on p.id = cui.user_id
    where cui.is_equipped and p.active and auth.uid() is not null
    order by cui.user_id, i.item_type;
$$;

-- Equipar/remover muda o visual de todos: os apps recarregam pelo carimbo de versao
drop trigger if exists trg_bump_app_version_user_items on public.coin_user_items;
create trigger trg_bump_app_version_user_items after update of is_equipped on public.coin_user_items
    for each statement execute function public.bump_app_version();

revoke all on function public.equip_store_item(uuid) from public, anon;
grant execute on function public.equip_store_item(uuid) to authenticated;
revoke all on function public.unequip_store_item(uuid) from public, anon;
grant execute on function public.unequip_store_item(uuid) to authenticated;
revoke all on function public.get_equipped_cosmetics() from public, anon;
grant execute on function public.get_equipped_cosmetics() to authenticated;

commit;
