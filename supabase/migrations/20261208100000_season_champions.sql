-- Bolao WDD 2027 - Galeria de campeoes
--
-- 1. season_champions: podio final (1o a 3o) de cada temporada encerrada.
--    Nome e numeros ficam gravados (o historico nao depende dos palpites,
--    que podem ser arquivados). user_id liga ao perfil quando ele existe.
-- 2. record_season_podium(key): grava o podio a partir de get_ranking.
--    Interno: so activate_season chama. Nao apaga um podio ja gravado
--    se o ranking da temporada estiver vazio (ex.: temporada arquivada).
-- 3. activate_season grava o podio da temporada que encerra.
--
-- Temporadas antigas (2026) entram por script SQL rodado no SQL Editor.

create table if not exists public.season_champions (
    season_key text not null references public.seasons (key) on delete cascade,
    "position" integer not null check ("position" between 1 and 3),
    user_id uuid references public.profiles (id) on delete set null,
    player_name text not null check (length(trim(player_name)) > 0),
    points numeric not null default 0,
    exact_hits integer not null default 0,
    near_misses integer not null default 0,
    bets_count integer not null default 0,
    recorded_at timestamptz not null default now(),
    primary key (season_key, player_name)
);

create index if not exists season_champions_season_idx on public.season_champions (season_key, "position");

alter table public.season_champions enable row level security;

drop policy if exists season_champions_read on public.season_champions;
create policy season_champions_read on public.season_champions
    for select to authenticated using (true);

revoke all on public.season_champions from anon;
revoke insert, update, delete on public.season_champions from authenticated;
grant select on public.season_champions to authenticated;

create or replace function public.record_season_podium(p_season_key text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    if p_season_key is null or not exists (select 1 from public.seasons s where s.key = p_season_key) then
        return 0;
    end if;

    select count(*) into v_count
    from public.get_ranking(p_season_key, null) r
    where r.points > 0 and r."position" <= 3;

    if v_count = 0 then
        return 0;
    end if;

    delete from public.season_champions c where c.season_key = p_season_key;
    insert into public.season_champions (season_key, "position", user_id, player_name, points, exact_hits, near_misses, bets_count)
    select p_season_key, r."position", r.user_id, coalesce(nullif(trim(r.user_name), ''), 'Participante'),
           r.points, r.exact_hits, r.near_misses, r.bets_count
    from public.get_ranking(p_season_key, null) r
    where r.points > 0 and r."position" <= 3;

    return v_count;
end;
$$;

revoke all on function public.record_season_podium(text) from public;
revoke all on function public.record_season_podium(text) from anon;
revoke all on function public.record_season_podium(text) from authenticated;

create or replace function public.activate_season(p_key text)
returns public.seasons
language plpgsql
security definer
set search_path = public
as $$
declare
    v_season public.seasons%rowtype;
    v_previous text;
begin
    if auth.uid() is null or not public.is_admin() then
        raise exception 'Apenas administradores podem ativar temporadas';
    end if;

    select * into v_season from public.seasons s where s.key = trim(coalesce(p_key, ''));
    if not found then
        raise exception 'Temporada não encontrada';
    end if;

    if v_season.is_active then
        return v_season;
    end if;

    select s.key into v_previous from public.seasons s where s.is_active;

    -- Podio final da temporada que encerra (antes de mudar a ativa)
    perform public.record_season_podium(v_previous);

    update public.seasons s
    set is_active = false,
        ends_on = coalesce(s.ends_on, (now() at time zone 'America/Sao_Paulo')::date)
    where s.is_active;

    update public.seasons s
    set is_active = true, ends_on = null
    where s.key = v_season.key
    returning * into v_season;

    insert into public.coin_settings (season_key) values (v_season.key)
    on conflict (season_key) do nothing;

    -- Carteiras da nova temporada (bonus so para quem nunca recebeu) e saldo transportado
    perform * from public.initialize_coin_wallets_for_season(v_season.key, false);
    perform public.carry_coin_balances(v_previous, v_season.key);

    return v_season;
end;
$$;

revoke all on function public.activate_season(text) from public;
revoke all on function public.activate_season(text) from anon;
grant execute on function public.activate_season(text) to authenticated;
