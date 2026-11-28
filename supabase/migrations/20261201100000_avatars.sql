-- Bolao WDD 2027 - Avatares: time do coracao e espaco "Avatar" na loja
--
-- Camadas do avatar (do fundo para a frente):
--   1. Iniciais (padrao)
--   2. Escudo do time do coracao (profiles.favorite_team), escolhido no Perfil, gratis
--   3. Item do espaco "Avatar" (profile_avatar) comprado na loja e em uso
--   + a moldura (profile_frame) continua como anel em volta.

begin;

-- 1. Time do coracao
alter table public.profiles add column if not exists favorite_team text;
alter table public.profiles drop constraint if exists profiles_favorite_team_length;
alter table public.profiles add constraint profiles_favorite_team_length
    check (favorite_team is null or length(trim(favorite_team)) between 2 and 40);

-- O participante so altera o proprio time (profiles so e editavel pelo admin)
create or replace function public.set_favorite_team(p_team text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_team text := nullif(trim(coalesce(p_team, '')), '');
begin
    if auth.uid() is null then
        raise exception 'Usuário não autenticado';
    end if;
    if v_team is not null and length(v_team) not between 2 and 40 then
        raise exception 'Nome de time inválido';
    end if;
    update public.profiles set favorite_team = v_team where id = auth.uid();
end;
$$;

-- Time de cada participante ativo (uma leitura para todos)
create or replace function public.get_favorite_teams()
returns table (user_id uuid, favorite_team text)
language sql
stable
security definer
set search_path = public
as $$
    select p.id, p.favorite_team
    from public.profiles p
    where p.active and p.favorite_team is not null and auth.uid() is not null;
$$;

revoke all on function public.set_favorite_team(text) from public, anon;
grant execute on function public.set_favorite_team(text) to authenticated;
revoke all on function public.get_favorite_teams() from public, anon;
grant execute on function public.get_favorite_teams() to authenticated;

-- 2. Espaco "Avatar" nos itens da loja
alter table public.coin_store_items drop constraint if exists coin_store_items_type_allowed;
alter table public.coin_store_items add constraint coin_store_items_type_allowed
    check (item_type in ('profile_frame', 'profile_badge', 'profile_title', 'match_card_skin', 'profile_avatar'));

-- Equipar aceita o novo espaco (resto igual a Fase 13)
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
    if v_type not in ('profile_frame', 'profile_badge', 'profile_title', 'match_card_skin', 'profile_avatar') then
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

revoke all on function public.equip_store_item(uuid) from public, anon;
grant execute on function public.equip_store_item(uuid) to authenticated;

-- 3. Dois avatares de futebol no catalogo da temporada ativa (novas temporadas copiam)
insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement)
select cs.season_key, v.code, v.name, v.description, 'profile_avatar', v.price, v.rarity, v.preview_value, true, v.sort_order, v.unlock_achievement
from public.coin_settings cs
cross join (values
    ('avatar_golden_ball', 'Bola de Ouro', 'Avatar para quem cravou 5 placares.', 450, 'epico', '#f2c14e', 160, 'exact_5'),
    ('avatar_round_trophy', 'Troféu da Rodada', 'Avatar para quem foi o melhor da rodada 3 vezes.', 600, 'lendario', '#f2c14e', 170, 'round_best_3')
) as v(code, name, description, price, rarity, preview_value, sort_order, unlock_achievement)
where cs.season_key = public.current_season_key()
on conflict (season_key, code) do nothing;

commit;
