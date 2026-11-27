-- Bolao WDD 2027 - Fase 11: desafios entre participantes valendo WDD Coins
--
-- Tipos (v1, liquidados pelo sistema com os dados do bolao):
--   round_duel  : quem fizer mais pontos na rodada. Empate devolve.
--   round_first : o desafiante aposta que termina a rodada em 1o (1o dividido
--                 conta) com pontos; o desafiado fica com o "contra".
--   bonus_duel  : quem chegar mais perto do placar do jogo bonus da rodada
--                 (soma das diferencas de gols). Empate, ou ninguem apostou, devolve.
--
-- Regras (padroes de 16/11/2026, ajustaveis aqui):
--   - Criar e aceitar ate o primeiro jogo da rodada (horario de Sao Paulo).
--   - Valor ate 30% do saldo disponivel de quem cria e de quem aceita.
--   - Ate 3 desafios abertos (pendentes ou aceitos) por participante na rodada.
--   - Admin nao participa. Sem taxa da casa.
--   - As Coins ficam no saldo bloqueado da carteira da temporada ativa.
--   - Liquidacao automatica quando o admin processa a rodada (trigger em
--     coin_round_processes). Pendentes viram "expirado" e devolvem as Coins.
-- Escrita so pelas funcoes abaixo; todos os participantes leem os desafios.

begin;

-- 1. Lancamento de desafio perdido (as Coins bloqueadas saem da carteira)
alter table public.coin_transactions drop constraint if exists coin_transactions_type_allowed;
alter table public.coin_transactions add constraint coin_transactions_type_allowed check (
    transaction_type in (
        'initial_balance', 'round_reward', 'bonus_reward', 'full_round_reward',
        'admin_adjustment', 'purchase',
        'challenge_lock', 'challenge_release', 'challenge_reward', 'challenge_loss',
        'reversal', 'season_carry_out', 'season_carry_in'
    )
);

-- 2. Desafios
create table if not exists public.coin_challenges (
    id uuid primary key default gen_random_uuid(),
    season_key text not null references public.seasons(key) on update cascade on delete restrict,
    round_id text not null references public.rounds(id) on update cascade on delete restrict,
    kind text not null,
    challenger_id uuid not null references public.profiles(id) on update cascade on delete restrict,
    opponent_id uuid not null references public.profiles(id) on update cascade on delete restrict,
    stake integer not null,
    match_id text references public.matches(id) on update cascade on delete set null,
    status text not null default 'pending',
    winner_id uuid references public.profiles(id) on update cascade on delete set null,
    result jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    responded_at timestamptz,
    settled_at timestamptz,
    constraint coin_challenges_kind_allowed check (kind in ('round_duel', 'round_first', 'bonus_duel')),
    constraint coin_challenges_status_allowed check (status in ('pending', 'accepted', 'declined', 'canceled', 'expired', 'settled', 'void')),
    constraint coin_challenges_stake_positive check (stake > 0),
    constraint coin_challenges_two_people check (challenger_id <> opponent_id)
);

create index if not exists idx_coin_challenges_round on public.coin_challenges (round_id, status);
create index if not exists idx_coin_challenges_season on public.coin_challenges (season_key, created_at desc);

alter table public.coin_challenges enable row level security;

drop policy if exists "authenticated read challenges" on public.coin_challenges;
create policy "authenticated read challenges" on public.coin_challenges
    for select to authenticated using (true);

-- Desafio criado/aceito/liquidado: os apps de todos recarregam (carimbo de versao)
drop trigger if exists trg_bump_app_version_challenges on public.coin_challenges;
create trigger trg_bump_app_version_challenges after insert or update or delete on public.coin_challenges
    for each statement execute function public.bump_app_version();

-- 3. Auxiliares internas (sem permissao para participantes)

-- Prazo: primeiro jogo da rodada, no horario de Sao Paulo
create or replace function public.challenge_round_deadline(p_round_id text)
returns timestamp
language sql
stable
security definer
set search_path = public
as $$
    select min(m.match_date + m.match_time) from public.matches m where m.round_id = p_round_id;
$$;

-- Movimenta a carteira da temporada do desafio e registra no extrato
create or replace function public.challenge_wallet_move(
    p_challenge public.coin_challenges,
    p_user_id uuid,
    p_available_delta integer,
    p_locked_delta integer,
    p_type text,
    p_amount integer,
    p_description text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_wallet public.coin_wallets%rowtype;
begin
    -- A carteira ja existe (as Coins bloqueadas sairam dela). Sem initialize_coin_wallet
    -- aqui: quem recusa ou liquida mexe na carteira de outra pessoa.
    insert into public.coin_wallets (season_key, user_id, available_balance, locked_balance)
    values (p_challenge.season_key, p_user_id, 0, 0)
    on conflict on constraint coin_wallets_unique_user_season do nothing;

    select * into v_wallet from public.coin_wallets cw
    where cw.season_key = p_challenge.season_key and cw.user_id = p_user_id
    for update;

    if v_wallet.available_balance + p_available_delta < 0 then
        raise exception 'Saldo de WDD Coins insuficiente';
    end if;
    if v_wallet.locked_balance + p_locked_delta < 0 then
        raise exception 'Saldo bloqueado inconsistente no desafio';
    end if;

    update public.coin_wallets cw
    set available_balance = cw.available_balance + p_available_delta,
        locked_balance = cw.locked_balance + p_locked_delta,
        updated_at = now()
    where cw.id = v_wallet.id
    returning * into v_wallet;

    insert into public.coin_transactions (
        wallet_id, season_key, user_id, transaction_type, amount,
        available_balance_after, locked_balance_after,
        reference_type, reference_id, description, metadata, created_by
    ) values (
        v_wallet.id, p_challenge.season_key, p_user_id, p_type, p_amount,
        v_wallet.available_balance, v_wallet.locked_balance,
        'challenge', p_challenge.id::text, p_description,
        jsonb_build_object('kind', p_challenge.kind, 'round_id', p_challenge.round_id, 'stake', p_challenge.stake),
        auth.uid()
    );
end;
$$;

-- Valida valor (teto de 30%) e limite de 3 abertos na rodada para quem entra
create or replace function public.challenge_check_entry(p_season_key text, p_round_id text, p_user_id uuid, p_stake integer, p_ignore uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_available integer;
    v_open integer;
begin
    perform public.initialize_coin_wallet(p_season_key, p_user_id);
    select available_balance into v_available from public.coin_wallets
    where season_key = p_season_key and user_id = p_user_id;

    if p_stake > floor(coalesce(v_available, 0) * 0.3) then
        raise exception 'Valor acima do limite: até 30%% do saldo disponível (% WDD Coins)', floor(coalesce(v_available, 0) * 0.3)::integer;
    end if;

    select count(*) into v_open from public.coin_challenges c
    where c.round_id = p_round_id and c.status in ('pending', 'accepted')
      and (c.challenger_id = p_user_id or c.opponent_id = p_user_id)
      and (p_ignore is null or c.id <> p_ignore);
    if v_open >= 3 then
        raise exception 'Limite de 3 desafios abertos por rodada';
    end if;
end;
$$;

-- 4. Participante: criar
create or replace function public.create_challenge(p_kind text, p_opponent_id uuid, p_round_id text, p_stake integer)
returns public.coin_challenges
language plpgsql
security definer
set search_path = public
as $$
declare
    v_me uuid := auth.uid();
    v_round public.rounds%rowtype;
    v_deadline timestamp;
    v_match_id text;
    v_challenge public.coin_challenges%rowtype;
begin
    if v_me is null then
        raise exception 'Usuário não autenticado';
    end if;
    if public.is_admin() then
        raise exception 'O admin não participa de desafios';
    end if;
    if p_kind not in ('round_duel', 'round_first', 'bonus_duel') then
        raise exception 'Tipo de desafio inválido';
    end if;
    if p_opponent_id is null or p_opponent_id = v_me then
        raise exception 'Escolha outro participante para desafiar';
    end if;
    if not exists (select 1 from public.profiles p where p.id = p_opponent_id and p.role <> 'admin' and p.active) then
        raise exception 'Participante não disponível para desafios';
    end if;
    if coalesce(p_stake, 0) <= 0 then
        raise exception 'Informe um valor maior que zero';
    end if;

    select * into v_round from public.rounds r where r.id = p_round_id;
    if not found or v_round.season_key is distinct from public.current_season_key() then
        raise exception 'Rodada não encontrada na temporada ativa';
    end if;

    v_deadline := public.challenge_round_deadline(p_round_id);
    if v_deadline is null or v_deadline <= (now() at time zone 'America/Sao_Paulo') then
        raise exception 'Desafios desta rodada já fecharam (o primeiro jogo começou)';
    end if;

    if p_kind = 'bonus_duel' then
        select m.id into v_match_id from public.matches m where m.round_id = p_round_id and m.is_bonus limit 1;
        if v_match_id is null then
            raise exception 'Esta rodada não tem jogo bônus';
        end if;
    end if;

    perform public.challenge_check_entry(v_round.season_key, p_round_id, v_me, p_stake);

    insert into public.coin_challenges (season_key, round_id, kind, challenger_id, opponent_id, stake, match_id)
    values (v_round.season_key, p_round_id, p_kind, v_me, p_opponent_id, p_stake, v_match_id)
    returning * into v_challenge;

    perform public.challenge_wallet_move(v_challenge, v_me, -p_stake, p_stake, 'challenge_lock', -p_stake,
        'Desafio criado: ' || p_stake || ' WDD Coins bloqueadas');

    return v_challenge;
end;
$$;

-- 5. Desafiado: aceitar ou recusar
create or replace function public.respond_challenge(p_challenge_id uuid, p_accept boolean)
returns public.coin_challenges
language plpgsql
security definer
set search_path = public
as $$
declare
    v_me uuid := auth.uid();
    v_challenge public.coin_challenges%rowtype;
begin
    select * into v_challenge from public.coin_challenges c where c.id = p_challenge_id for update;
    if not found then
        raise exception 'Desafio não encontrado';
    end if;
    if v_me is null or v_challenge.opponent_id <> v_me then
        raise exception 'Só o participante desafiado pode responder';
    end if;
    if v_challenge.status <> 'pending' then
        raise exception 'Este desafio não está mais aguardando resposta';
    end if;
    if public.challenge_round_deadline(v_challenge.round_id) <= (now() at time zone 'America/Sao_Paulo') then
        raise exception 'Desafios desta rodada já fecharam (o primeiro jogo começou)';
    end if;

    if p_accept then
        perform public.challenge_check_entry(v_challenge.season_key, v_challenge.round_id, v_me, v_challenge.stake, v_challenge.id);
        perform public.challenge_wallet_move(v_challenge, v_me, -v_challenge.stake, v_challenge.stake, 'challenge_lock', -v_challenge.stake,
            'Desafio aceito: ' || v_challenge.stake || ' WDD Coins bloqueadas');
        update public.coin_challenges set status = 'accepted', responded_at = now()
        where id = v_challenge.id returning * into v_challenge;
    else
        perform public.challenge_wallet_move(v_challenge, v_challenge.challenger_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
            'Desafio recusado: WDD Coins devolvidas');
        update public.coin_challenges set status = 'declined', responded_at = now()
        where id = v_challenge.id returning * into v_challenge;
    end if;

    return v_challenge;
end;
$$;

-- 6. Desafiante: cancelar enquanto ninguem respondeu
create or replace function public.cancel_challenge(p_challenge_id uuid)
returns public.coin_challenges
language plpgsql
security definer
set search_path = public
as $$
declare
    v_challenge public.coin_challenges%rowtype;
begin
    select * into v_challenge from public.coin_challenges c where c.id = p_challenge_id for update;
    if not found then
        raise exception 'Desafio não encontrado';
    end if;
    if auth.uid() is null or v_challenge.challenger_id <> auth.uid() then
        raise exception 'Só quem criou o desafio pode cancelar';
    end if;
    if v_challenge.status <> 'pending' then
        raise exception 'Só dá para cancelar desafio que ainda não foi respondido';
    end if;

    perform public.challenge_wallet_move(v_challenge, v_challenge.challenger_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
        'Desafio cancelado: WDD Coins devolvidas');
    update public.coin_challenges set status = 'canceled', responded_at = now()
    where id = v_challenge.id returning * into v_challenge;
    return v_challenge;
end;
$$;

-- 7. Pendentes vencidos: devolve as Coins de quem criou (qualquer participante pode disparar)
create or replace function public.expire_overdue_challenges()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_challenge public.coin_challenges%rowtype;
    v_count integer := 0;
begin
    for v_challenge in
        select c.* from public.coin_challenges c
        where c.status = 'pending'
          and public.challenge_round_deadline(c.round_id) <= (now() at time zone 'America/Sao_Paulo')
        for update
    loop
        perform public.challenge_wallet_move(v_challenge, v_challenge.challenger_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
            'Desafio expirado sem resposta: WDD Coins devolvidas');
        update public.coin_challenges set status = 'expired', responded_at = now() where id = v_challenge.id;
        v_count := v_count + 1;
    end loop;
    return v_count;
end;
$$;

-- 8. Liquidacao da rodada
create or replace function public.settle_round_challenges(p_round_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_challenge public.coin_challenges%rowtype;
    v_a numeric;
    v_b numeric;
    v_pos integer;
    v_winner uuid;
    v_loser uuid;
    v_result jsonb;
    v_match public.matches%rowtype;
    v_count integer := 0;
begin
    -- Pendentes da rodada: expiram e devolvem
    for v_challenge in
        select c.* from public.coin_challenges c where c.round_id = p_round_id and c.status = 'pending' for update
    loop
        perform public.challenge_wallet_move(v_challenge, v_challenge.challenger_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
            'Desafio expirado sem resposta: WDD Coins devolvidas');
        update public.coin_challenges set status = 'expired', responded_at = now() where id = v_challenge.id;
    end loop;

    for v_challenge in
        select c.* from public.coin_challenges c where c.round_id = p_round_id and c.status = 'accepted' for update
    loop
        v_winner := null;

        if v_challenge.kind in ('round_duel', 'round_first') then
            select coalesce(max(gr.points), 0) into v_a from public.get_ranking(v_challenge.season_key, p_round_id) gr where gr.user_id = v_challenge.challenger_id;
            select coalesce(max(gr.points), 0) into v_b from public.get_ranking(v_challenge.season_key, p_round_id) gr where gr.user_id = v_challenge.opponent_id;
            if v_challenge.kind = 'round_duel' then
                if v_a > v_b then v_winner := v_challenge.challenger_id;
                elsif v_b > v_a then v_winner := v_challenge.opponent_id;
                end if;
                v_result := jsonb_build_object('challenger_points', v_a, 'opponent_points', v_b);
            else
                select min(gr."position") into v_pos from public.get_ranking(v_challenge.season_key, p_round_id) gr where gr.user_id = v_challenge.challenger_id;
                v_winner := case when v_pos = 1 and v_a > 0 then v_challenge.challenger_id else v_challenge.opponent_id end;
                v_result := jsonb_build_object('challenger_position', v_pos, 'challenger_points', v_a);
            end if;
        else
            select * into v_match from public.matches m where m.id = v_challenge.match_id;
            select abs(b.score_home - v_match.score_home) + abs(b.score_away - v_match.score_away) into v_a
            from public.bets b where b.user_id = v_challenge.challenger_id and b.match_id = v_challenge.match_id and b.score_home is not null;
            select abs(b.score_home - v_match.score_home) + abs(b.score_away - v_match.score_away) into v_b
            from public.bets b where b.user_id = v_challenge.opponent_id and b.match_id = v_challenge.match_id and b.score_home is not null;
            if v_a is not null and (v_b is null or v_a < v_b) then v_winner := v_challenge.challenger_id;
            elsif v_b is not null and (v_a is null or v_b < v_a) then v_winner := v_challenge.opponent_id;
            end if;
            v_result := jsonb_build_object('challenger_distance', v_a, 'opponent_distance', v_b,
                'final_score', v_match.score_home || ' x ' || v_match.score_away);
        end if;

        if v_winner is null then
            perform public.challenge_wallet_move(v_challenge, v_challenge.challenger_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
                'Desafio empatado: WDD Coins devolvidas');
            perform public.challenge_wallet_move(v_challenge, v_challenge.opponent_id, v_challenge.stake, -v_challenge.stake, 'challenge_release', v_challenge.stake,
                'Desafio empatado: WDD Coins devolvidas');
            update public.coin_challenges set status = 'void', result = v_result, settled_at = now() where id = v_challenge.id;
        else
            v_loser := case when v_winner = v_challenge.challenger_id then v_challenge.opponent_id else v_challenge.challenger_id end;
            perform public.challenge_wallet_move(v_challenge, v_winner, 2 * v_challenge.stake, -v_challenge.stake, 'challenge_reward', v_challenge.stake,
                'Desafio ganho: +' || v_challenge.stake || ' WDD Coins');
            perform public.challenge_wallet_move(v_challenge, v_loser, 0, -v_challenge.stake, 'challenge_loss', -v_challenge.stake,
                'Desafio perdido: -' || v_challenge.stake || ' WDD Coins');
            update public.coin_challenges set status = 'settled', winner_id = v_winner, result = v_result, settled_at = now() where id = v_challenge.id;
        end if;
        v_count := v_count + 1;
    end loop;

    return v_count;
end;
$$;

-- Processou a rodada (recompensas de Coins) -> liquida os desafios dela na mesma transacao
create or replace function public.settle_challenges_after_round_process()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    perform public.settle_round_challenges(new.round_id);
    return new;
end;
$$;

drop trigger if exists trg_settle_challenges_after_round_process on public.coin_round_processes;
create trigger trg_settle_challenges_after_round_process
    after insert on public.coin_round_processes
    for each row execute function public.settle_challenges_after_round_process();

-- 9. Permissoes
revoke all on function public.challenge_round_deadline(text) from public, anon, authenticated;
revoke all on function public.challenge_wallet_move(public.coin_challenges, uuid, integer, integer, text, integer, text) from public, anon, authenticated;
revoke all on function public.challenge_check_entry(text, text, uuid, integer, uuid) from public, anon, authenticated;
revoke all on function public.settle_round_challenges(text) from public, anon, authenticated;
revoke all on function public.settle_challenges_after_round_process() from public, anon, authenticated;

revoke all on function public.create_challenge(text, uuid, text, integer) from public, anon;
grant execute on function public.create_challenge(text, uuid, text, integer) to authenticated;
revoke all on function public.respond_challenge(uuid, boolean) from public, anon;
grant execute on function public.respond_challenge(uuid, boolean) to authenticated;
revoke all on function public.cancel_challenge(uuid) from public, anon;
grant execute on function public.cancel_challenge(uuid) to authenticated;
revoke all on function public.expire_overdue_challenges() from public, anon;
grant execute on function public.expire_overdue_challenges() to authenticated;

commit;
