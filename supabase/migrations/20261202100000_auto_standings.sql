-- Bolao WDD 2027 - Classificacao automatica pelos resultados dos jogos
--
-- seasons.standings_mode:
--   'auto'   (padrao): a tabela da temporada e recalculada pelo banco sempre que
--            um jogo e cadastrado, tem o placar lancado/corrigido ou e apagado.
--   'manual': como antes (cadastro manual/CSV na aba Classificacao do admin).
-- Temporadas que ja tem classificacao cadastrada (ex.: 2026, que comecou na
-- Rodada 20 e nao tem os 380 jogos) ficam em 'manual' para nao perder a tabela.
--
-- Calculo: 3 pontos por vitoria, 1 por empate, so jogos com resultado e placar.
-- Desempate (CBF): pontos, vitorias, saldo, gols pro, confronto direto entre os
-- empatados; persistindo, ordem alfabetica (o bolao nao registra cartoes).
-- Times sem jogo encerrado aparecem com zero (a tabela mostra os 20 desde o inicio).

begin;

alter table public.seasons add column if not exists standings_mode text not null default 'auto';
alter table public.seasons drop constraint if exists seasons_standings_mode_allowed;
alter table public.seasons add constraint seasons_standings_mode_allowed check (standings_mode in ('auto', 'manual'));

update public.seasons s
set standings_mode = 'manual'
where exists (select 1 from public.standings st where st.season_key = s.key);

-- Calculo (so leitura)
create or replace function public.compute_standings(p_season_key text)
returns table (
    "position" integer,
    team text,
    points integer,
    played integer,
    wins integer,
    draws integer,
    losses integer,
    goals_for integer,
    goals_against integer,
    goal_diff integer
)
language sql
stable
security definer
set search_path = public
as $$
    with season_matches as (
        select m.* from public.matches m
        join public.rounds r on r.id = m.round_id
        where r.season_key = p_season_key
    ),
    finished as (
        select * from season_matches
        where result is not null and score_home is not null and score_away is not null
    ),
    teams as (
        select home_team as team from season_matches
        union
        select away_team from season_matches
    ),
    lines as (
        select home_team as team, away_team as opponent, score_home as gf, score_away as ga from finished
        union all
        select away_team, home_team, score_away, score_home from finished
    ),
    totals as (
        select t.team,
               count(l.team)::integer as played,
               coalesce(sum(case when l.gf > l.ga then 1 else 0 end), 0)::integer as wins,
               coalesce(sum(case when l.gf = l.ga then 1 else 0 end), 0)::integer as draws,
               coalesce(sum(case when l.gf < l.ga then 1 else 0 end), 0)::integer as losses,
               coalesce(sum(l.gf), 0)::integer as goals_for,
               coalesce(sum(l.ga), 0)::integer as goals_against
        from teams t
        left join lines l on l.team = t.team
        group by t.team
    ),
    ranked as (
        select *, wins * 3 + draws as points, goals_for - goals_against as goal_diff,
               dense_rank() over (order by wins * 3 + draws desc, wins desc, goals_for - goals_against desc, goals_for desc) as tie_group
        from totals
    ),
    head_to_head as (
        select a.team,
               coalesce(sum(case when l.gf > l.ga then 3 when l.gf = l.ga then 1 else 0 end), 0)::integer as h2h_points
        from ranked a
        left join lines l on l.team = a.team
            and l.opponent in (select b.team from ranked b where b.tie_group = a.tie_group and b.team <> a.team)
        group by a.team
    )
    select (row_number() over (order by r.points desc, r.wins desc, r.goal_diff desc, r.goals_for desc, h.h2h_points desc, r.team))::integer,
           r.team, r.points, r.played, r.wins, r.draws, r.losses, r.goals_for, r.goals_against, r.goal_diff
    from ranked r
    join head_to_head h on h.team = r.team
    order by 1;
$$;

-- Grava a tabela calculada (so temporadas em modo automatico)
create or replace function public.refresh_auto_standings(p_season_key text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    if p_season_key is null or not exists (
        select 1 from public.seasons s where s.key = p_season_key and s.standings_mode = 'auto'
    ) then
        return 0;
    end if;

    delete from public.standings where season_key = p_season_key;
    insert into public.standings (id, position, team, points, played, wins, draws, losses, goals_for, goals_against, goal_diff, season_key)
    select 'auto-' || p_season_key || '-' || md5(c.team), c."position", c.team, c.points, c.played, c.wins, c.draws, c.losses,
           c.goals_for, c.goals_against, c.goal_diff, p_season_key
    from public.compute_standings(p_season_key) c;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

-- Jogos mudaram -> recalcula as temporadas afetadas (uma vez por comando)
create or replace function public.refresh_standings_after_matches()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_season text;
begin
    for v_season in
        select distinct r.season_key
        from public.rounds r
        where r.id in (
            select round_id from new_rows
            union
            select round_id from old_rows
        )
    loop
        perform public.refresh_auto_standings(v_season);
    end loop;
    return null;
end;
$$;

-- Triggers com tabelas de transicao (uma por evento; insert e delete usam tabela vazia do outro lado)
create or replace function public.refresh_standings_after_matches_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_season text;
begin
    for v_season in select distinct r.season_key from public.rounds r where r.id in (select round_id from new_rows) loop
        perform public.refresh_auto_standings(v_season);
    end loop;
    return null;
end;
$$;

create or replace function public.refresh_standings_after_matches_delete()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_season text;
begin
    for v_season in select distinct r.season_key from public.rounds r where r.id in (select round_id from old_rows) loop
        perform public.refresh_auto_standings(v_season);
    end loop;
    return null;
end;
$$;

drop trigger if exists trg_auto_standings_insert on public.matches;
create trigger trg_auto_standings_insert after insert on public.matches
    referencing new table as new_rows
    for each statement execute function public.refresh_standings_after_matches_insert();

drop trigger if exists trg_auto_standings_update on public.matches;
create trigger trg_auto_standings_update after update on public.matches
    referencing old table as old_rows new table as new_rows
    for each statement execute function public.refresh_standings_after_matches();

drop trigger if exists trg_auto_standings_delete on public.matches;
create trigger trg_auto_standings_delete after delete on public.matches
    referencing old table as old_rows
    for each statement execute function public.refresh_standings_after_matches_delete();

-- Admin troca o modo da temporada (ao voltar para 'auto', recalcula na hora)
create or replace function public.set_standings_mode(p_season_key text, p_mode text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null or not public.is_admin() then
        raise exception 'Apenas administradores podem mudar a classificação';
    end if;
    if p_mode not in ('auto', 'manual') then
        raise exception 'Modo inválido';
    end if;
    update public.seasons set standings_mode = p_mode where key = p_season_key;
    if not found then
        raise exception 'Temporada não encontrada';
    end if;
    perform public.refresh_auto_standings(p_season_key);
    return p_mode;
end;
$$;

revoke all on function public.compute_standings(text) from public, anon;
grant execute on function public.compute_standings(text) to authenticated;
revoke all on function public.refresh_auto_standings(text) from public, anon, authenticated;
revoke all on function public.refresh_standings_after_matches() from public, anon, authenticated;
revoke all on function public.refresh_standings_after_matches_insert() from public, anon, authenticated;
revoke all on function public.refresh_standings_after_matches_delete() from public, anon, authenticated;
revoke all on function public.set_standings_mode(text, text) from public, anon;
grant execute on function public.set_standings_mode(text, text) to authenticated;

-- Temporadas automaticas ja nascem com a tabela calculada
select public.refresh_auto_standings(s.key) from public.seasons s where s.standings_mode = 'auto';

commit;
