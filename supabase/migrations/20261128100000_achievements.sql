-- Bolao WDD 2027 - Fase 12: conquistas que liberam itens de futebol na loja
--
-- Conquistas calculadas pelo sistema (nada para o admin marcar), somando todas
-- as temporadas:
--   challenges_won_3      Matador          vencer 3 desafios
--   exact_5               Artilheiro       cravar 5 placares
--   round_best_3          Craque da rodada ser o melhor da rodada 3 vezes (premio de 1o lugar)
--   zero_zero_3           Paredao          acertar 3 empates 0x0
--   challenges_created_10 Provocador       criar 10 desafios (cancelados nao contam)
--
-- Itens com unlock_achievement so podem ser comprados por quem ja tem a
-- conquista. A compra continua custando WDD Coins (o item e permanente).

begin;

create table if not exists public.coin_achievements (
    code text primary key,
    name text not null,
    description text not null,
    goal integer not null check (goal > 0),
    sort_order integer not null default 0
);

alter table public.coin_achievements enable row level security;
drop policy if exists "authenticated read achievements" on public.coin_achievements;
create policy "authenticated read achievements" on public.coin_achievements
    for select to authenticated using (true);

insert into public.coin_achievements (code, name, description, goal, sort_order) values
    ('challenges_won_3', 'Matador', 'Vencer 3 desafios', 3, 10),
    ('exact_5', 'Artilheiro', 'Cravar 5 placares', 5, 20),
    ('round_best_3', 'Craque da rodada', 'Ser o melhor da rodada 3 vezes', 3, 30),
    ('zero_zero_3', 'Paredão', 'Acertar 3 empates 0x0', 3, 40),
    ('challenges_created_10', 'Provocador', 'Criar 10 desafios', 10, 50)
on conflict (code) do update
    set name = excluded.name, description = excluded.description, goal = excluded.goal, sort_order = excluded.sort_order;

alter table public.coin_store_items
    add column if not exists unlock_achievement text references public.coin_achievements(code) on update cascade on delete set null;

-- Progresso de cada conquista para um participante (todas as temporadas)
create or replace function public.get_achievements(p_user_id uuid default auth.uid())
returns table (
    code text,
    name text,
    description text,
    goal integer,
    progress integer,
    unlocked boolean,
    sort_order integer
)
language sql
stable
security definer
set search_path = public
as $$
    with counts as (
        select 'challenges_won_3'::text as code,
               (select count(*) from public.coin_challenges c
                where c.status = 'settled' and c.winner_id = p_user_id)::integer as n
        union all
        select 'exact_5',
               (select count(*) from public.bets b join public.matches m on m.id = b.match_id
                where b.user_id = p_user_id and m.result is not null
                  and b.score_home = m.score_home and b.score_away = m.score_away)::integer
        union all
        select 'round_best_3',
               (select count(distinct ct.reference_id) from public.coin_transactions ct
                where ct.user_id = p_user_id and ct.reference_type = 'round_position'
                  and ct.metadata->>'position' = '1')::integer
        union all
        select 'zero_zero_3',
               (select count(*) from public.bets b join public.matches m on m.id = b.match_id
                where b.user_id = p_user_id and m.result is not null
                  and m.score_home = 0 and m.score_away = 0
                  and b.score_home = 0 and b.score_away = 0)::integer
        union all
        select 'challenges_created_10',
               (select count(*) from public.coin_challenges c
                where c.challenger_id = p_user_id and c.status <> 'canceled')::integer
    )
    select a.code, a.name, a.description, a.goal,
           least(coalesce(c.n, 0), a.goal) as progress,
           coalesce(c.n, 0) >= a.goal as unlocked,
           a.sort_order
    from public.coin_achievements a
    left join counts c on c.code = a.code
    where auth.uid() is not null
    order by a.sort_order;
$$;

revoke all on function public.get_achievements(uuid) from public, anon;
grant execute on function public.get_achievements(uuid) to authenticated;

create or replace function public.has_achievement(p_user_id uuid, p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((select a.unlocked from public.get_achievements(p_user_id) a where a.code = p_code), false);
$$;

revoke all on function public.has_achievement(uuid, text) from public, anon, authenticated;

-- Compra: item com conquista so para quem ja tem a conquista (resto igual a Fase 10)
create or replace function public.purchase_coin_store_item(
    p_season_key text,
    p_item_id uuid
)
returns table (
    item_id uuid,
    available_balance integer,
    locked_balance integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_item public.coin_store_items%rowtype;
    v_wallet public.coin_wallets%rowtype;
    v_achievement text;
begin
    if v_user_id is null then
        raise exception 'Usuário não autenticado';
    end if;

    select * into v_item
    from public.coin_store_items csi
    where csi.id = p_item_id and csi.season_key = p_season_key and csi.is_active = true;

    if not found then
        raise exception 'Item da loja não encontrado ou indisponível';
    end if;

    if v_item.unlock_achievement is not null and not public.has_achievement(v_user_id, v_item.unlock_achievement) then
        select a.name || ' (' || a.description || ')' into v_achievement from public.coin_achievements a where a.code = v_item.unlock_achievement;
        raise exception 'Item bloqueado: conquiste % para liberar', coalesce(v_achievement, v_item.unlock_achievement);
    end if;

    if exists (
        select 1
        from public.coin_user_items cui
        join public.coin_store_items owned on owned.id = cui.item_id
        where cui.user_id = v_user_id and owned.code = v_item.code
    ) then
        raise exception 'Você já tem este item';
    end if;

    perform public.initialize_coin_wallet(p_season_key, v_user_id);

    select * into v_wallet
    from public.coin_wallets cw
    where cw.season_key = p_season_key and cw.user_id = v_user_id
    for update;

    if not found then
        raise exception 'Carteira WDD Coins não encontrada';
    end if;

    if v_wallet.available_balance < v_item.price then
        raise exception 'Saldo de WDD Coins insuficiente';
    end if;

    update public.coin_wallets cw
    set available_balance = cw.available_balance - v_item.price, updated_at = now()
    where cw.id = v_wallet.id
    returning * into v_wallet;

    insert into public.coin_user_items (season_key, user_id, item_id)
    values (p_season_key, v_user_id, p_item_id);

    insert into public.coin_transactions (
        wallet_id, season_key, user_id, transaction_type, amount,
        available_balance_after, locked_balance_after,
        reference_type, reference_id, description, metadata
    ) values (
        v_wallet.id, p_season_key, v_user_id, 'purchase', v_item.price * -1,
        v_wallet.available_balance, v_wallet.locked_balance,
        'store_item', v_item.id, 'Compra na loja: ' || v_item.name,
        jsonb_build_object('item_code', v_item.code, 'item_type', v_item.item_type, 'rarity', v_item.rarity)
    );

    return query select v_item.id, v_wallet.available_balance, v_wallet.locked_balance;
end;
$$;

revoke all on function public.purchase_coin_store_item(text, uuid) from public;
revoke all on function public.purchase_coin_store_item(text, uuid) from anon;
grant execute on function public.purchase_coin_store_item(text, uuid) to authenticated;

-- Nova temporada copia tambem a conquista que libera cada item (resto igual a Fase 5)
create or replace function public.create_season(
    p_key text,
    p_name text default null,
    p_starts_on date default null
)
returns public.seasons
language plpgsql
security definer
set search_path = public
as $$
declare
    v_key text := trim(coalesce(p_key, ''));
    v_name text := nullif(trim(coalesce(p_name, '')), '');
    v_source text;
    v_season public.seasons%rowtype;
begin
    if auth.uid() is null or not public.is_admin() then
        raise exception 'Apenas administradores podem criar temporadas';
    end if;

    if v_key !~ '^[0-9]{4}$' then
        raise exception 'A temporada deve ser um ano com 4 dígitos, por exemplo 2028';
    end if;

    if exists (select 1 from public.seasons s where s.key = v_key) then
        raise exception 'A temporada % já existe', v_key;
    end if;

    insert into public.seasons (key, name, starts_on, is_active)
    values (v_key, coalesce(v_name, 'Brasileirão ' || v_key), p_starts_on, false)
    returning * into v_season;

    select cs.season_key into v_source
    from public.coin_settings cs
    where cs.season_key <> v_key
    order by (cs.season_key is not distinct from public.current_season_key()) desc, cs.season_key desc
    limit 1;

    if v_source is null then
        insert into public.coin_settings (season_key) values (v_key)
        on conflict (season_key) do nothing;
    else
        insert into public.coin_settings (
            season_key, initial_balance, first_place_reward, second_place_reward, third_place_reward,
            exact_score_reward, bonus_exact_score_reward, full_round_participation_reward
        )
        select v_key, cs.initial_balance, cs.first_place_reward, cs.second_place_reward, cs.third_place_reward,
               cs.exact_score_reward, cs.bonus_exact_score_reward, cs.full_round_participation_reward
        from public.coin_settings cs
        where cs.season_key = v_source
        on conflict (season_key) do nothing;

        insert into public.coin_store_items (
            season_key, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement
        )
        select v_key, i.code, i.name, i.description, i.item_type, i.price, i.rarity, i.preview_value, i.is_active, i.sort_order, i.unlock_achievement
        from public.coin_store_items i
        where i.season_key = v_source
        on conflict (season_key, code) do nothing;
    end if;

    return v_season;
end;
$$;

revoke all on function public.create_season(text, text, date) from public;
revoke all on function public.create_season(text, text, date) from anon;
grant execute on function public.create_season(text, text, date) to authenticated;

-- Itens de futebol (catalogo da temporada ativa; novas temporadas copiam)
insert into public.coin_store_items (season_key, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement)
select cs.season_key, v.code, v.name, v.description, v.item_type, v.price, v.rarity, v.preview_value, true, v.sort_order, v.unlock_achievement
from public.coin_settings cs
cross join (values
    ('badge_captain_armband', 'Braçadeira de Capitão', 'Selo para quem venceu 3 desafios.', 'profile_badge', 300, 'raro', '#2f80ed', 110, 'challenges_won_3'),
    ('frame_golden_boot', 'Chuteira de Ouro', 'Moldura dourada para quem cravou 5 placares.', 'profile_frame', 400, 'epico', '#f2c14e', 120, 'exact_5'),
    ('card_shirt_10', 'Camisa 10', 'Visual de card para quem foi o melhor da rodada 3 vezes.', 'match_card_skin', 500, 'epico', '#e5484d', 130, 'round_best_3'),
    ('badge_goalkeeper_glove', 'Luva de Goleiro', 'Selo para quem acertou 3 empates 0x0.', 'profile_badge', 250, 'raro', '#3fcf7f', 140, 'zero_zero_3'),
    ('title_referee_whistle', 'Apito do Árbitro', 'Título "Provocador" para quem criou 10 desafios.', 'profile_title', 200, 'comum', '#b8c7bd', 150, 'challenges_created_10')
) as v(code, name, description, item_type, price, rarity, preview_value, sort_order, unlock_achievement)
where cs.season_key = public.current_season_key()
on conflict (season_key, code) do nothing;

commit;
