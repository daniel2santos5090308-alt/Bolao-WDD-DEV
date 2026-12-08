import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/* ---------- ambiente de navegador minimo ---------- */

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
}

const localStorageMock = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true });

const { isMatchStarted, getLoginEmail } = await import('../src/services/utils.ts');
const { calculateMatchPoints, formatPoints, getScoringSettings } = await import('../src/services/scoring.ts');
const { getCanonicalTeamName, getTeamInitials, getTeamLogoUrl } = await import('../src/services/teams.ts');
const mappers = await import('../src/services/mappers.ts');
const storage = await import('../src/services/storage.ts');
const { logout } = await import('../src/services/auth.ts');
const { setSupabaseClientForTests } = await import('../src/services/supabase.ts');
const { SESSION_KEY } = await import('../src/services/session.ts');

const rootDir = path.resolve(import.meta.dirname, '..');

/* ---------- utils ---------- */

test('isMatchStarted usa o horario de Brasilia (-03:00), independente do fuso do aparelho', () => {
  // 19:00 em Brasilia = 22:00 UTC
  assert.equal(isMatchStarted('2027-01-27', '19:00', new Date('2027-01-27T21:59:00Z')), false);
  assert.equal(isMatchStarted('2027-01-27', '19:00', new Date('2027-01-27T22:00:00Z')), true);
  // Aceita "HH:MM:SS" vindo do banco
  assert.equal(isMatchStarted('2027-01-27', '19:00:00', new Date('2027-01-27T22:00:01Z')), true);
});

test('getLoginEmail mantem e-mails e mapeia usuarios para @bolao.local', () => {
  assert.equal(getLoginEmail('daniel'), 'daniel@bolao.local');
  assert.equal(getLoginEmail(' Daniel '), 'daniel@bolao.local');
  assert.equal(getLoginEmail('admin@bolao.local'), 'admin@bolao.local');
});

/* ---------- pontuacao de um palpite ---------- */

const settings = getScoringSettings({
  scoringSettings: { exactScorePoints: 10, nearMissPoints: 7, wrongPoints: 0, bonusMultiplier: 2, bonusEnabled: true }
});

function finishedMatch(home: number, away: number, isBonus = false): BolaoMatch {
  return {
    id: 'm1', roundId: 'r1', date: '2027-01-27', time: '19:00', homeTeam: 'A', awayTeam: 'B',
    isBonus, result: home > away ? 'home' : home < away ? 'away' : 'draw', score: { home, away }
  };
}

test('calculateMatchPoints: placar exato, na trave, erro e bonus x2', () => {
  const exact = calculateMatchPoints(finishedMatch(2, 1), { scoreHome: 2, scoreAway: 1 }, settings);
  assert.equal(exact.points, 10);
  assert.equal(exact.label, 'Placar exato');
  assert.equal(exact.isExact, true);

  const near = calculateMatchPoints(finishedMatch(2, 1), { scoreHome: 1, scoreAway: 0 }, settings);
  assert.equal(near.points, 7);
  assert.equal(near.label, 'Na trave');
  assert.equal(near.isNearMiss, true);

  const wrong = calculateMatchPoints(finishedMatch(2, 1), { scoreHome: 1, scoreAway: 1 }, settings);
  assert.equal(wrong.points, 0);
  assert.equal(wrong.isHit, false);

  const bonus = calculateMatchPoints(finishedMatch(1, 1, true), { scoreHome: 1, scoreAway: 1 }, settings);
  assert.equal(bonus.points, 20);
  assert.equal(bonus.multiplier, 2);
});

test('calculateMatchPoints: jogo sem placar ou palpite oculto fica "Aguardando"', () => {
  const pending = { ...finishedMatch(0, 0), result: null, score: null };
  assert.equal(calculateMatchPoints(pending, { scoreHome: 1, scoreAway: 0 }, settings).label, 'Aguardando');

  // Palpite de outro participante ainda oculto pelo banco (sem placar)
  const hidden = calculateMatchPoints(finishedMatch(1, 0), { scoreHome: null, scoreAway: null }, settings);
  assert.equal(hidden.points, 0);
  assert.equal(hidden.label, 'Aguardando');
});

test('formatPoints omite zeros decimais desnecessarios', () => {
  assert.equal(formatPoints(50), '50');
  assert.equal(formatPoints(103.0), '103');
  assert.equal(formatPoints(10.5), '10,5');
  assert.equal(formatPoints(7.25), '7,25');
  assert.equal(formatPoints(Number.NaN), '0');
});

/* ---------- times ---------- */

test('teams: nomes canonicos, escudo e iniciais', () => {
  assert.equal(getCanonicalTeamName('Gremio'), 'Grêmio');
  assert.equal(getCanonicalTeamName('sao paulo'), 'São Paulo');
  assert.equal(getCanonicalTeamName('Red Bull Bragantino'), 'RB Bragantino');
  assert.ok(getTeamLogoUrl('Flamengo')?.startsWith('https://'));
  assert.equal(getTeamLogoUrl('Time Inexistente'), null);
  assert.equal(getTeamInitials('Time Inexistente'), 'TI');
  assert.equal(getTeamInitials('Bahia'), 'BA');
  assert.equal(getTeamInitials(''), '?');
});

/* ---------- mapeadores ---------- */

test('mappers convertem jogo do Supabase para o app e de volta', () => {
  const row = {
    id: 'm1', round_id: 'r1', match_date: '2026-07-04', match_time: '19:30:00',
    home_team: 'Flamengo', away_team: 'Palmeiras', odd_home: '1.75', odd_draw: '3.25', odd_away: '4.10',
    is_bonus: true, result: 'home', score_home: 2, score_away: 1
  };

  const match = mappers.toMatch(row);
  assert.deepEqual(match, {
    id: 'm1', roundId: 'r1', date: '2026-07-04', time: '19:30', homeTeam: 'Flamengo', awayTeam: 'Palmeiras',
    odds: { home: 1.75, draw: 3.25, away: 4.1 }, isBonus: true, result: 'home', score: { home: 2, away: 1 }
  });

  assert.deepEqual(mappers.fromMatch(match), {
    id: 'm1', round_id: 'r1', match_date: '2026-07-04', match_time: '19:30', home_team: 'Flamengo',
    away_team: 'Palmeiras', odd_home: 1.75, odd_draw: 3.25, odd_away: 4.1, is_bonus: true, result: 'home',
    score_home: 2, score_away: 1
  });

  assert.equal(mappers.toMatch({ ...row, score_home: null, score_away: null, result: null }).score, null);
});

test('mappers.toBet preserva palpite oculto como null (nao vira 0)', () => {
  assert.deepEqual(mappers.toBet({ pick: null, score_home: null, score_away: null, created_at: 'x' }), {
    pick: null, scoreHome: null, scoreAway: null, createdAt: 'x'
  });
});

/* ---------- camada de dados (Supabase falso) ---------- */

function createSupabaseMock(state: { version: number }) {
  const calls = { snapshot: 0, version: 0, ranking: 0, upsert: 0, signOut: 0 };

  const client = {
    auth: { signOut: async () => { calls.signOut += 1; return { error: null }; } },
    from(table: string) {
      const query: any = {
        select() { return query; },
        eq() { return query; },
        in() { return query; },
        order() { return query; },
        maybeSingle: async () => {
          if (table === 'app_meta') {
            calls.version += 1;
            return { data: { version: state.version }, error: null };
          }
          return { data: null, error: null };
        },
        upsert: async () => {
          calls.upsert += 1;
          return { error: null };
        },
        delete() { return query; },
        then(resolve: (value: unknown) => void) { resolve({ data: [], error: null }); }
      };
      return query;
    },
    rpc: async (name: string) => {
      if (name === 'get_app_snapshot') {
        calls.snapshot += 1;
        return {
          data: {
            version: state.version,
            season: { key: '2027', name: 'Brasileirão 2027' },
            profiles: [{ id: 'u1', legacy_id: 'u1', username: 'daniel', name: 'Daniel', role: 'user' }],
            rounds: [{ id: 'r1', name: 'Rodada 1', number: 1, season_key: '2027' }],
            matches: [],
            standings: [],
            scoring_settings: { id: 'default', exact_score_points: 10, near_miss_points: 7, wrong_points: 0, bonus_multiplier: 2, bonus_enabled: true },
            my_bets: [{ user_id: 'u1', match_id: 'm1', pick: 'home', score_home: 2, score_away: 1, created_at: '2027-01-27T10:00:00Z' }]
          },
          error: null
        };
      }
      if (name === 'get_ranking') {
        calls.ranking += 1;
        return {
          data: [{ position: 1, user_id: 'u1', user_name: 'Daniel', points: '10.00', exact_hits: 1, near_misses: 0, bonus_hits: 0, bets_count: 1 }],
          error: null
        };
      }
      return { data: null, error: { message: `rpc inesperada: ${name}` } };
    }
  };

  return { client, calls };
}

function resetAll() {
  localStorageMock.clear();
  storage.resetMemoryForTests();
  setSupabaseClientForTests(null);
}

test('getData baixa um snapshot, guarda em cache e so baixa de novo quando o carimbo muda', async () => {
  resetAll();
  const state = { version: 5 };
  const { client, calls } = createSupabaseMock(state);
  setSupabaseClientForTests(client);
  localStorageMock.setItem(SESSION_KEY, JSON.stringify({ id: 'u1', name: 'Daniel', role: 'user' }));

  // Cargas simultaneas = 1 chamada so
  const [firstLoad, secondLoad] = await Promise.all([storage.getData(), storage.getData()]);
  assert.equal(calls.snapshot, 1);
  assert.deepEqual(firstLoad, secondLoad);
  assert.equal(firstLoad.season?.key, '2027');
  assert.equal(firstLoad.bets.u1.m1.scoreHome, 2);

  // Retorna copia: mutacao externa nao afeta o cache
  firstLoad.rounds.push({ id: 'mutated', name: 'Mutated', number: 99 });
  assert.equal((await storage.getData()).rounds.length, 1);

  // Gravacao atualiza o cache local sem baixar tudo de novo
  await storage.addRound({ id: 'r2', name: 'Rodada Cache', number: 2 });
  assert.equal((await storage.getData()).rounds.length, 2);
  assert.equal(calls.snapshot, 1);
  assert.equal(calls.version, 0);

  // Passado o intervalo, consulta so o carimbo; mesma versao = sem novo snapshot
  storage.expireVersionCheckForTests();
  await storage.getData();
  assert.equal(calls.version, 1);
  assert.equal(calls.snapshot, 1);

  // Versao mudou no banco = baixa o snapshot de novo
  state.version = 6;
  storage.expireVersionCheckForTests();
  const refreshed = await storage.getData();
  assert.equal(calls.snapshot, 2);
  assert.equal(refreshed.version, 6);

  // Recarga da pagina: reaproveita o cache persistido (so confere o carimbo)
  storage.resetMemoryForTests();
  const second = createSupabaseMock(state);
  setSupabaseClientForTests(second.client);
  const restored = await storage.getData();
  assert.equal(restored.version, 6);
  assert.equal(second.calls.snapshot, 0);
  assert.equal(second.calls.version, 1);

  // Logout limpa sessao e cache persistido
  await logout();
  assert.equal(localStorageMock.getItem(storage.PERSIST_KEY), null);
  assert.equal(localStorageMock.getItem(SESSION_KEY), null);
  assert.equal(second.calls.signOut, 1);
});

test('cache persistido de outro usuario e ignorado', async () => {
  resetAll();
  const { client, calls } = createSupabaseMock({ version: 1 });
  setSupabaseClientForTests(client);
  localStorageMock.setItem(storage.PERSIST_KEY, JSON.stringify({ userId: 'outro', data: { version: 1, rounds: [] } }));
  localStorageMock.setItem(SESSION_KEY, JSON.stringify({ id: 'u1', name: 'Daniel', role: 'user' }));

  await storage.getData();
  assert.equal(calls.snapshot, 1);
});

test('getRanking mapeia o ranking do banco e guarda em cache por versao', async () => {
  resetAll();
  const { client, calls } = createSupabaseMock({ version: 1 });
  setSupabaseClientForTests(client);

  const ranking = await storage.getRanking(null);
  await storage.getRanking('all');
  assert.equal(calls.ranking, 1);
  assert.deepEqual(ranking[0], {
    id: 'u1', name: 'Daniel', position: 1, points: 10, exactHits: 1, nearMisses: 0, bonusHits: 0, betsCount: 1
  });

  await storage.getRanking('r1');
  assert.equal(calls.ranking, 2);
});

test('sem configuracao do Supabase, as chamadas falham com mensagem clara', async () => {
  resetAll();
  await assert.rejects(storage.getData(), /Supabase/);
});

/* ---------- paginas estaticas ---------- */

const htmlPages = ['index.html', 'react.html', 'public/login.html', 'public/admin.html', 'public/user.html', 'public/404.html'];

test('paginas HTML so referenciam arquivos locais que existem', () => {
  for (const page of htmlPages) {
    const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
    const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);

    for (const reference of references) {
      if (/^(https?:|#|mailto:)/.test(reference)) continue;
      const localPath = reference.split('?')[0].replace(/^\//, '');
      const candidates = [path.join(rootDir, localPath), path.join(rootDir, 'public', localPath)];
      assert.ok(candidates.some((candidate) => fs.existsSync(candidate)), `${page} referencia arquivo inexistente: ${reference}`);
    }
  }
});

test('paginas HTML nao carregam o JS legado nem expoem cadastro publico', () => {
  for (const page of htmlPages) {
    const html = fs.readFileSync(path.join(rootDir, page), 'utf8').toLowerCase();
    assert.equal(/storage-supabase|supabase-init|ranking\.js|teams\.js|bolaolegacy/.test(html), false, `${page} ainda carrega JS legado`);
    assert.equal(html.includes('firebase'), false, `${page} nao deve referenciar Firebase`);
    assert.equal(html.includes('signup'), false, `${page} nao deve expor signup`);
    assert.equal(html.includes('register'), false, `${page} nao deve expor register`);
  }
});

/* ---------- rodada atual e rotulos de Coins ---------- */

test('getCurrentRoundId: primeira rodada (por numero) com jogo sem resultado; senao, a ultima', async () => {
  const { getCurrentRoundId } = await import('../src/services/matches.ts');
  const rounds = [{ id: 'r2', name: 'Rodada 2', number: 2 }, { id: 'r1', name: 'Rodada 1', number: 1 }, { id: 'r3', name: 'Rodada 3', number: 3 }];
  const match = (id: string, roundId: string, result: string | null): BolaoMatch => ({ id, roundId, date: '2027-01-27', time: '19:00', homeTeam: 'A', awayTeam: 'B', result });

  assert.equal(getCurrentRoundId(rounds, [match('a', 'r1', 'home'), match('b', 'r2', null), match('c', 'r3', null)]), 'r2');
  assert.equal(getCurrentRoundId(rounds, [match('a', 'r1', 'home'), match('b', 'r2', 'draw')]), 'r3');
  assert.equal(getCurrentRoundId([], []), '');
});

test('coinLabels traduz tipo e raridade gravados no banco', async () => {
  const { getItemTypeLabel, getRarityLabel } = await import('../src/services/coinLabels.ts');
  assert.equal(getItemTypeLabel('profile_badge'), 'Selo de perfil');
  assert.equal(getItemTypeLabel('desconhecido'), 'desconhecido');
  assert.equal(getRarityLabel('epico'), 'Épico');
  assert.equal(getRarityLabel('Lendario'), 'Lendário');
  assert.equal(getRarityLabel('raro'), 'Raro');
});

test('unsavedChanges: pergunta só com palpite pendente e zera ao confirmar', async () => {
  const { setUnsavedCount, getUnsavedCount, confirmDiscardUnsaved, unsavedMessage } = await import('../src/services/unsavedChanges.ts');
  const asked: string[] = [];

  setUnsavedCount(0);
  assert.equal(confirmDiscardUnsaved((message) => { asked.push(message); return false; }), true);
  assert.equal(asked.length, 0);

  setUnsavedCount(2);
  assert.equal(confirmDiscardUnsaved(() => false), false);
  assert.equal(getUnsavedCount(), 2);
  assert.equal(confirmDiscardUnsaved(() => true), true);
  assert.equal(getUnsavedCount(), 0);

  assert.match(unsavedMessage(1), /1 palpite não salvo\. .*esse palpite\?/);
  assert.match(unsavedMessage(3), /3 palpites não salvos\. .*esses palpites\?/);
});

test('seasons: valida o ano, nome padrao, datas e ordem', async () => {
  const { validateSeasonKey, defaultSeasonName, formatIsoDate, describeSeasonPeriod, sortSeasons } = await import('../src/services/seasons.ts');
  const existing = [
    { key: '2026', name: 'Brasileirão 2026', startsOn: null, endsOn: '2026-12-06', isActive: false },
    { key: '2027', name: 'Brasileirão 2027', startsOn: '2027-01-27', endsOn: null, isActive: true }
  ];

  assert.equal(validateSeasonKey('2028', existing), '');
  assert.equal(validateSeasonKey(' 2028 ', existing), '');
  assert.match(validateSeasonKey('28', existing), /4 dígitos/);
  assert.match(validateSeasonKey('abcd', existing), /4 dígitos/);
  assert.equal(validateSeasonKey('2027', existing), 'A temporada 2027 já existe.');

  assert.equal(defaultSeasonName('2028'), 'Brasileirão 2028');
  assert.equal(formatIsoDate('2027-01-27'), '27/01/2027');
  assert.equal(formatIsoDate(null), '');
  assert.equal(describeSeasonPeriod(existing[0]), 'Encerrada em 06/12/2026');
  assert.equal(describeSeasonPeriod(existing[1]), 'Desde 27/01/2027');
  assert.equal(describeSeasonPeriod({ ...existing[1], endsOn: '2027-12-08' }), '27/01/2027 a 08/12/2027');
  assert.deepEqual(sortSeasons(existing).map((season) => season.key), ['2027', '2026']);
});

/* ---------- Fase 6: rodada atual com jogos adiados e importacao da tabela ---------- */

function f6Match(id: string, roundId: string, date: string, result: string | null = null, home = `${id}-casa`, away = `${id}-fora`, time = '19:00'): BolaoMatch {
  return { id, roundId, date, time, homeTeam: home, awayTeam: away, result };
}

test('getCurrentRoundId ignora jogo adiado de rodada antiga (caso real de 2026)', async () => {
  const { getCurrentRoundId, isPostponedMatch } = await import('../src/services/matches.ts');
  const rounds = [{ id: 'r21', name: 'Rodada 21', number: 2 }, { id: 'r35', name: 'Rodada 35', number: 16 }];
  const r21 = [
    f6Match('a', 'r21', '2026-07-29', 'home'), f6Match('b', 'r21', '2026-07-29', 'draw'),
    f6Match('c', 'r21', '2026-07-30', 'away'), f6Match('d', 'r21', '2026-09-16', 'home'),
    f6Match('e', 'r21', '2026-11-14') // Chapecoense x Vasco, adiado e ainda sem resultado
  ];
  const r35 = [f6Match('f', 'r35', '2026-11-14', 'draw'), f6Match('g', 'r35', '2026-11-18'), f6Match('h', 'r35', '2026-11-19')];

  assert.equal(isPostponedMatch(r21[4], r21), true);
  assert.equal(isPostponedMatch(r21[3], r21), true);
  assert.equal(isPostponedMatch(r21[0], r21), false);
  assert.equal(getCurrentRoundId(rounds, [...r21, ...r35]), 'r35');

  // So sobrou o adiado: abre na rodada dele
  const r35Done = r35.map((match) => ({ ...match, result: 'home' }));
  assert.equal(getCurrentRoundId(rounds, [...r21, ...r35Done]), 'r21');
});

test('jogo de segunda-feira numa rodada de fim de semana nao e adiado', async () => {
  const { getCurrentRoundId, isPostponedMatch } = await import('../src/services/matches.ts');
  const rounds = [{ id: 'r1', name: 'Rodada 1', number: 1 }, { id: 'r2', name: 'Rodada 2', number: 2 }];
  const r1 = [
    f6Match('a', 'r1', '2027-02-06', 'home'), f6Match('b', 'r1', '2027-02-07', 'home'),
    f6Match('c', 'r1', '2027-02-07', 'draw'), f6Match('d', 'r1', '2027-02-08')
  ];
  assert.equal(isPostponedMatch(r1[3], r1), false);
  assert.equal(getCurrentRoundId(rounds, [...r1, f6Match('e', 'r2', '2027-02-11')]), 'r1');
});

test('parseCsvDate e parseCsvTime aceitam os formatos da CBF', async () => {
  const { parseCsvDate, parseCsvTime } = await import('../src/services/scheduleImport.ts');
  assert.equal(parseCsvDate('27/01/2027'), '2027-01-27');
  assert.equal(parseCsvDate('7/2/27'), '2027-02-07');
  assert.equal(parseCsvDate('2027-01-27'), '2027-01-27');
  assert.equal(parseCsvDate('31/02/2027'), '');
  assert.equal(parseCsvDate('amanha'), '');
  assert.equal(parseCsvTime('19:00'), '19:00');
  assert.equal(parseCsvTime('9:30'), '09:30');
  assert.equal(parseCsvTime('16h'), '16:00');
  assert.equal(parseCsvTime('21h30'), '21:30');
  assert.equal(parseCsvTime('25:00'), '');
  assert.equal(parseCsvTime('a definir'), '');
});

test('parseScheduleCsv: cabecalho opcional, separadores, nomes oficiais e erros por linha', async () => {
  const { parseScheduleCsv } = await import('../src/services/scheduleImport.ts');

  const ok = parseScheduleCsv('rodada;data;hora;mandante;visitante\n1;27/01/2027;19:00;Vasco da Gama;Atletico Mineiro\n\nRodada 2;31/01/2027;16h;Gremio;Inter-RS');
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.rows.length, 2);
  assert.deepEqual(ok.rows[0], { line: 2, roundNumber: 1, date: '2027-01-27', time: '19:00', homeTeam: 'Vasco', awayTeam: 'Atlético-MG' });
  assert.equal(ok.rows[1].roundNumber, 2);
  assert.equal(ok.rows[1].homeTeam, 'Grêmio');

  const comma = parseScheduleCsv('3,2027-02-10,21:30,Bahia,Vitoria');
  assert.equal(comma.rows[0].awayTeam, 'Vitória');

  const bad = parseScheduleCsv('rodada;data;hora;mandante;visitante\n1;31/02/2027;19:00;Bahia;Bahia\n2;01/02/2027\nx;01/02/2027;a definir;Santos;Remo');
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors.length, 3);
  assert.match(bad.errors[0], /Linha 2: data "31\/02\/2027" inválida.*Bahia contra ele mesmo/);
  assert.match(bad.errors[1], /Linha 3: esperava 5 colunas/);
  assert.match(bad.errors[2], /Linha 4: rodada "x" inválida.*hora "a definir" inválida/);

  assert.deepEqual(parseScheduleCsv('   ').errors, ['Cole ou carregue o CSV com os jogos.']);
});

test('planScheduleImport: cria, remarca, nao mexe em resultado e avisa', async () => {
  const { parseScheduleCsv, planScheduleImport } = await import('../src/services/scheduleImport.ts');
  const rounds = [{ id: 'r1', name: 'Rodada 1', number: 1 }];
  const matches = [
    f6Match('m1', 'r1', '2027-01-27', null, 'Vasco', 'Flamengo', '19:00'),
    f6Match('m2', 'r1', '2027-01-27', null, 'Palmeiras', 'Santos', '21:30'),
    f6Match('m3', 'r1', '2027-01-26', 'home', 'Bahia', 'Grêmio', '16:00')
  ];
  const csv = [
    'rodada;data;hora;mandante;visitante',
    '1;27/01/2027;19:00;Vasco da Gama;Flamengo',
    '1;28/01/2027;20:00;Palmeiras;Santos',
    '1;30/01/2027;16:00;Bahia;Gremio',
    '2;03/02/2027;19:00;Flamengo;Novo Clube FC',
    '2;03/02/2027;21:00;Flamengo;Santos',
    '2;03/02/2027;19:00;Flamengo;Novo Clube FC'
  ].join('\n');

  const parsed = parseScheduleCsv(csv);
  assert.deepEqual(parsed.errors, []);
  const plan = planScheduleImport(parsed.rows, rounds, matches);

  assert.deepEqual(plan.newRounds, [{ number: 2, name: 'Rodada 2' }]);
  assert.deepEqual(plan.creates.map((row) => `${row.roundNumber}:${row.homeTeam}x${row.awayTeam}`), ['2:FlamengoxNovo Clube FC', '2:FlamengoxSantos']);
  assert.equal(plan.updates.length, 1);
  assert.deepEqual(plan.updates[0].from, { date: '2027-01-27', time: '21:30' });
  assert.equal(plan.updates[0].match.id, 'm2');
  assert.equal(plan.updates[0].match.date, '2027-01-28');
  assert.equal(plan.unchanged, 2);
  assert.deepEqual(plan.unknownTeams, ['Novo Clube FC']);
  assert.equal(plan.errors.length, 1);
  assert.match(plan.errors[0], /Linha 7: .*repete a linha 5/);
  assert.ok(plan.warnings.some((text) => /Bahia x Grêmio já tem resultado/.test(text)));
  assert.ok(plan.warnings.some((text) => /Rodada 2: Flamengo aparece em mais de um jogo/.test(text)));
  assert.ok(plan.warnings.some((text) => /Rodada 1 ficará com 3 jogos/.test(text)));
});

test('teams: isSameTeam e isKnownTeam usam os apelidos', async () => {
  const { isSameTeam, isKnownTeam } = await import('../src/services/teams.ts');
  assert.equal(isSameTeam('Vasco', 'Vasco da Gama'), true);
  assert.equal(isSameTeam('Atlético MG', 'Atletico-MG'), true);
  assert.equal(isSameTeam('Bragantino', 'Red Bull Bragantino'), true);
  assert.equal(isSameTeam('Santos', 'São Paulo'), false);
  assert.equal(isKnownTeam('Sao Paulo'), true);
  assert.equal(isKnownTeam('Novo Clube FC'), false);
});

/* ---------- Fase 7: participantes ---------- */

test('participants: usuario sugerido, validacoes e senha provisoria', async () => {
  const { suggestUsername, validateUsername, validatePassword, generateTemporaryPassword, sortParticipants } = await import('../src/services/participants.ts');
  const existing = [
    { id: '1', username: 'ana', name: 'Ana', role: 'user', active: true },
    { id: '2', username: 'admin', name: 'Admin', role: 'admin', active: true }
  ];

  assert.equal(suggestUsername('Ana Paula'), 'ana.paula');
  assert.equal(suggestUsername('  João  da Silva!  '), 'joao.da.silva');
  assert.equal(validateUsername('ana.paula', existing), '');
  assert.equal(validateUsername('ANA', existing), 'O usuário ana já existe.');
  assert.match(validateUsername('ab', existing), /3 a 30 caracteres/);
  assert.match(validateUsername('ana paula', existing), /3 a 30 caracteres/);
  assert.match(validateUsername('.ana', existing), /3 a 30 caracteres/);
  assert.equal(validatePassword('123456'), '');
  assert.match(validatePassword('12345'), /pelo menos 6/);

  const password = generateTemporaryPassword();
  assert.equal(password.length, 8);
  assert.match(password, /^[a-hjkmnp-z2-9]+$/);
  assert.notEqual(generateTemporaryPassword(), generateTemporaryPassword());

  const sorted = sortParticipants([
    { id: 'c', username: 'carla', name: 'Carla', role: 'user', active: false },
    { id: 'b', username: 'bruno', name: 'Bruno', role: 'user', active: true },
    { id: 'a', username: 'ana', name: 'Ana', role: 'user', active: true }
  ]);
  assert.deepEqual(sorted.map((item) => item.id), ['a', 'b', 'c']);
});

/* ---------- Fase 8: app instalavel ---------- */

test('pwa: aviso de nova versao so com build diferente e fora do modo dev', async () => {
  const { isNewBuild, isIos } = await import('../src/pwa/pwa.ts');
  assert.equal(isNewBuild('abc', 'def'), true);
  assert.equal(isNewBuild('abc', 'abc'), false);
  assert.equal(isNewBuild('abc', null), false);
  assert.equal(isNewBuild('abc', ''), false);
  assert.equal(isNewBuild('dev', 'def'), false);

  assert.equal(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(isIos('Mozilla/5.0 (Linux; Android 15; Pixel 7)', 5), false);
});

test('participants: erro da Edge Function vira mensagem util', async () => {
  const { describeFunctionError, FUNCTION_NOT_DEPLOYED } = await import('../src/services/participants.ts');
  assert.equal(describeFunctionError(404, { code: 'NOT_FOUND', message: 'Requested function was not found' }, 'x'), FUNCTION_NOT_DEPLOYED);
  assert.equal(describeFunctionError(409, { error: 'O usuário ana já existe.' }, 'x'), 'O usuário ana já existe.');
  assert.equal(describeFunctionError(401, null, 'x'), 'Sessão expirada. Saia e entre de novo.');
  assert.equal(describeFunctionError(500, null, 'Não foi possível criar o participante.'), 'Não foi possível criar o participante.');
});

/* ---------- Fase 10: itens permanentes ---------- */

test('getOwnedItemCodes: item comprado em outra temporada conta como adquirido', async () => {
  const { getOwnedItemCodes } = await import('../src/services/coinInventory.ts');
  const items2028 = [
    { id: 'new-1', code: 'badge_cravador', name: 'Selo', description: '', itemType: 'profile_badge', price: 200, rarity: 'raro', previewValue: '', isActive: true, sortOrder: 1 },
    { id: 'new-2', code: 'frame_gold_goal', name: 'Moldura', description: '', itemType: 'profile_frame', price: 250, rarity: 'raro', previewValue: '', isActive: true, sortOrder: 2 }
  ];
  const inventory = [
    { id: 'u1', itemId: 'old-1', itemCode: 'badge_cravador', seasonKey: '2027', purchasedAt: '', isEquipped: false },
    { id: 'u2', itemId: 'new-2', itemCode: '', seasonKey: '2028', purchasedAt: '', isEquipped: false }
  ];
  const owned = getOwnedItemCodes(inventory, items2028);
  assert.deepEqual([...owned].sort(), ['badge_cravador', 'frame_gold_goal']);
  assert.equal(getOwnedItemCodes([], items2028).size, 0);
});

/* ---------- Fase 11: desafios ---------- */

test('challengeRules: teto de 30%, limite por rodada e validacoes', async () => {
  const { maxStake, validateNewChallenge, countOpenInRound, pendingForMe, describeOutcome, toChallenge } = await import('../src/services/challengeRules.ts');
  assert.equal(maxStake(1000), 300);
  assert.equal(maxStake(130), 39);
  assert.equal(maxStake(0), 0);

  const base = { me: 'a', opponentId: 'b', stake: 100, availableBalance: 1000, openInRound: 0, roundOpen: true, kind: 'round_duel' as const, roundHasBonus: true };
  assert.equal(validateNewChallenge(base), '');
  assert.match(validateNewChallenge({ ...base, stake: 301 }), /até 30% .*300 WDD Coins/);
  assert.match(validateNewChallenge({ ...base, stake: 0 }), /maior que zero/);
  assert.match(validateNewChallenge({ ...base, stake: 10.5 }), /inteiro/);
  assert.match(validateNewChallenge({ ...base, opponentId: '' }), /Escolha quem/);
  assert.match(validateNewChallenge({ ...base, opponentId: 'a' }), /outro participante/);
  assert.match(validateNewChallenge({ ...base, openInRound: 3 }), /Limite de 3/);
  assert.match(validateNewChallenge({ ...base, roundOpen: false }), /já fecharam/);
  assert.match(validateNewChallenge({ ...base, kind: 'bonus_duel', roundHasBonus: false }), /não tem jogo bônus/);

  const make = (id: string, status: string, challenger: string, opponent: string, roundId = 'r1') =>
    toChallenge({ id, season_key: '2027', round_id: roundId, kind: 'round_duel', challenger_id: challenger, opponent_id: opponent, stake: 100, status, created_at: '' });
  const list = [
    make('1', 'pending', 'a', 'b'), make('2', 'accepted', 'c', 'a'), make('3', 'declined', 'a', 'c'),
    make('4', 'pending', 'a', 'b', 'r2'), make('5', 'pending', 'c', 'a')
  ];
  assert.equal(countOpenInRound(list, 'a', 'r1'), 3);
  assert.deepEqual(pendingForMe(list, 'a').map((item) => item.id), ['5']);
  assert.deepEqual(pendingForMe(list, 'b').map((item) => item.id), ['1', '4']);

  const names = (id: string) => ({ a: 'Ana', b: 'Bruno' }[id] || '?');
  const settled = toChallenge({ id: 'x', kind: 'round_duel', challenger_id: 'a', opponent_id: 'b', stake: 300, status: 'settled', winner_id: 'b' });
  assert.equal(describeOutcome(settled, names), 'Bruno levou 600 WDD Coins.');
  assert.match(describeOutcome({ ...settled, status: 'void', winnerId: null }, names), /Empate/);
  assert.match(describeOutcome({ ...settled, status: 'expired', winnerId: null }, names), /a tempo/);
  assert.equal(describeOutcome({ ...settled, status: 'accepted', winnerId: null }, names), '');
});

/* ---------- Fase 12: conquistas ---------- */

test('achievementRules: bloqueio do item mostra o que falta', async () => {
  const { toAchievement, getItemLock, progressPercent } = await import('../src/services/achievementRules.ts');
  const paredao = toAchievement({ code: 'zero_zero_3', name: 'Paredão', description: 'Acertar 3 empates 0x0', goal: 3, progress: 1, unlocked: false });
  const matador = toAchievement({ code: 'challenges_won_3', name: 'Matador', description: 'Vencer 3 desafios', goal: 3, progress: 3, unlocked: true });
  const list = [paredao, matador];

  assert.equal(getItemLock(null, list), null);
  assert.equal(getItemLock('challenges_won_3', list), null);
  assert.equal(getItemLock('zero_zero_3', list)?.text, 'Paredão (Acertar 3 empates 0x0) · 1/3');
  assert.equal(getItemLock('desconhecida', list)?.text, 'Liberado por uma conquista');
  assert.equal(progressPercent(paredao), 33);
  assert.equal(progressPercent(matador), 100);
  assert.equal(toAchievement({ goal: 5, progress: 9 }).progress, 5);
  assert.equal(toAchievement({ goal: 0, progress: -2 }).progress, 0);
});

/* ---------- Fase 13: visual dos participantes ---------- */

test('cosmetics: espacos, titulo, cor e visual do card', async () => {
  const { groupCosmetics, titleText, colorOf, skinAppliesTo, initialsOf, slotOf } = await import('../src/services/cosmetics.ts');
  const byUser = groupCosmetics([
    { user_id: 'u1', item_type: 'profile_frame', code: 'frame_golden_boot', name: 'Chuteira de Ouro', preview_value: '#f2c14e', rarity: 'epico' },
    { user_id: 'u1', item_type: 'profile_badge', code: 'badge_cravador', name: 'Selo Cravador', preview_value: '/assets/store/cravador.png', rarity: 'raro' },
    { user_id: 'u1', item_type: 'profile_title', code: 'title_referee_whistle', name: 'Apito do Árbitro', preview_value: '#b8c7bd', rarity: 'comum' },
    { user_id: 'u2', item_type: 'match_card_skin', code: 'card_bonus_glow', name: 'Card Bônus Iluminado', preview_value: '#f59e0b', rarity: 'epico' },
    { user_id: 'u3', item_type: 'desconhecido', code: 'x', name: 'X', preview_value: '', rarity: '' }
  ]);
  assert.deepEqual(Object.keys(byUser).sort(), ['u1', 'u2']);
  assert.equal(byUser.u1.frame?.name, 'Chuteira de Ouro');
  assert.equal(titleText(byUser.u1.title), 'Provocador');
  assert.equal(titleText(undefined), '');
  assert.equal(colorOf(byUser.u1.frame), '#f2c14e');
  assert.equal(colorOf(byUser.u1.badge), '');
  assert.equal(skinAppliesTo(byUser.u2.skin, { isBonus: false }), false);
  assert.equal(skinAppliesTo(byUser.u2.skin, { isBonus: true }), true);
  assert.equal(skinAppliesTo({ itemType: 'match_card_skin', code: 'card_shirt_10', name: 'Camisa 10', previewValue: '#e5484d', rarity: 'epico' }, { isBonus: false }), true);
  assert.equal(initialsOf('Ana Paula Souza'), 'AS');
  assert.equal(initialsOf('Bruno'), 'BR');
  assert.equal(slotOf('profile_badge'), 'badge');
  assert.equal(slotOf('qualquer'), null);
});

/* ---------- Fase 14: admin da loja ---------- */

test('storeAdminRules: codigo, validacoes, imagem e conversao', async () => {
  const { slugifyCode, validateStoreItemForm, validateImageFile, emptyStoreItemForm, formToRow, rowToForm, isColorValue } = await import('../src/services/storeAdminRules.ts');
  assert.equal(slugifyCode('Bola de Ouro 2027!'), 'bola_de_ouro_2027');
  assert.equal(slugifyCode('  Luva do Goleiro  '), 'luva_do_goleiro');

  const ok = { ...emptyStoreItemForm(), name: 'Bola de Ouro', code: 'bola_de_ouro', description: 'Selo dourado' };
  assert.deepEqual(validateStoreItemForm(ok, ['badge_cravador']), []);
  assert.match(validateStoreItemForm({ ...ok, code: 'Bola De Ouro' }, []).join(' '), /Código/);
  assert.match(validateStoreItemForm(ok, ['bola_de_ouro']).join(' '), /Já existe/);
  assert.deepEqual(validateStoreItemForm({ ...ok, id: 'x' }, ['bola_de_ouro']), []);
  assert.match(validateStoreItemForm({ ...ok, price: '-1' }, []).join(' '), /Preço/);
  assert.match(validateStoreItemForm({ ...ok, itemType: 'chapeu' }, []).join(' '), /espaço/);
  assert.match(validateStoreItemForm({ ...ok, previewValue: '' }, []).join(' '), /cor ou envie/);

  assert.equal(validateImageFile({ type: 'image/png', size: 1000 }), '');
  assert.match(validateImageFile({ type: 'image/svg+xml', size: 1000 }), /PNG, JPG ou WEBP/);
  assert.match(validateImageFile({ type: 'image/png', size: 2 * 1024 * 1024 }), /1 MB/);

  const row = formToRow({ ...ok, unlockAchievement: '' }, '2027');
  assert.equal(row.unlock_achievement, null);
  assert.equal(row.price, 100);
  assert.equal('id' in row, false);
  assert.deepEqual(rowToForm({ ...row, id: 'i1' }).code, 'bola_de_ouro');
  assert.equal(isColorValue('#f2c14e'), true);
  assert.equal(isColorValue('https://x/img.png'), false);
});

/* ---------- Fase 15: destaques ---------- */

test('highlights: cada destaque, empates e ausencia de dados', async () => {
  const { computeHighlights, efficiencyThreshold } = await import('../src/services/highlights.ts');
  const { toChallenge } = await import('../src/services/challengeRules.ts');
  const ranking = [
    { id: 'a', name: 'Ana', points: 60, exactHits: 4, nearMisses: 2, bonusHits: 1, betsCount: 10 },
    { id: 'b', name: 'Bruno', points: 58, exactHits: 4, nearMisses: 3, bonusHits: 2, betsCount: 10 },
    { id: 'c', name: 'Carla', points: 30, exactHits: 1, nearMisses: 1, bonusHits: 0, betsCount: 3 }
  ];
  const row = (userId: string, roundNumber: number, roundPoints: number, position: number) =>
    ({ roundId: `r${roundNumber}`, roundNumber, roundName: `Rodada ${roundNumber}`, userId, userName: userId, roundPoints, roundPosition: 1, totalPoints: 0, position });
  const history = [row('a', 1, 30, 1), row('b', 1, 20, 3), row('c', 1, 25, 2), row('a', 2, 30, 1), row('b', 2, 38, 2), row('c', 2, 5, 3)];
  const challenges = [
    toChallenge({ id: '1', kind: 'round_duel', challenger_id: 'c', opponent_id: 'b', stake: 100, status: 'settled', winner_id: 'c' }),
    toChallenge({ id: '2', kind: 'round_duel', challenger_id: 'c', opponent_id: 'a', stake: 50, status: 'settled', winner_id: 'c' }),
    toChallenge({ id: '3', kind: 'round_duel', challenger_id: 'a', opponent_id: 'b', stake: 30, status: 'void' })
  ];

  assert.equal(efficiencyThreshold(ranking), 5);
  const byKey = Object.fromEntries(computeHighlights(ranking, history, challenges).map((item) => [item.key, item]));
  assert.deepEqual(byKey.top_scorer.userIds, ['a', 'b']);
  assert.equal(byKey.top_scorer.value, '4 cravadas');
  assert.deepEqual(byKey.bonus_king.userIds, ['b']);
  assert.equal(byKey.bonus_king.value, '2 acertos em bônus');
  assert.deepEqual(byKey.efficiency.userIds, ['a']);
  assert.equal(byKey.efficiency.value, '6,0 pts por palpite');
  assert.deepEqual(byKey.best_round.userIds, ['b']);
  assert.equal(byKey.best_round.value, '38 pts na Rodada 2');
  assert.deepEqual(byKey.rising.userIds, ['b']);
  assert.equal(byKey.rising.value, 'subiu 1 posição na Rodada 2');
  assert.deepEqual(byKey.challenge_king.userIds, ['c']);
  assert.equal(byKey.challenge_king.value, '2 desafios vencidos · +150 WDD Coins');

  assert.deepEqual(computeHighlights([], [], []), []);
  const zeros = ranking.map((item) => ({ ...item, points: 0, exactHits: 0, bonusHits: 0 }));
  assert.deepEqual(computeHighlights(zeros, [row('a', 1, 0, 1)], []).map((item) => item.key), []);
});

/* ---------- Avatares: time do coracao e espaco Avatar ---------- */

test('avatares: espaco avatar, time do coracao e lista de times', async () => {
  const { groupCosmetics, withFavoriteTeams, slotOf, avatarIcon } = await import('../src/services/cosmetics.ts');
  const { listKnownTeams } = await import('../src/services/teams.ts');
  const grouped = groupCosmetics([
    { user_id: 'u1', item_type: 'profile_avatar', code: 'avatar_golden_ball', name: 'Bola de Ouro', preview_value: '#f2c14e', rarity: 'epico' }
  ]);
  assert.equal(slotOf('profile_avatar'), 'avatar');
  assert.equal(grouped.u1.avatar?.name, 'Bola de Ouro');
  assert.equal(avatarIcon(grouped.u1.avatar!), 'bi-dribbble');
  assert.equal(avatarIcon({ itemType: 'profile_avatar', code: 'criado_pelo_admin', name: 'X', previewValue: '', rarity: '' }), 'bi-star-fill');

  const merged = withFavoriteTeams(grouped, [{ user_id: 'u1', favorite_team: 'Vasco' }, { user_id: 'u2', favorite_team: 'Flamengo' }, { user_id: 'u3', favorite_team: '  ' }]);
  assert.equal(merged.u1.favoriteTeam, 'Vasco');
  assert.equal(merged.u1.avatar?.code, 'avatar_golden_ball');
  assert.equal(merged.u2.favoriteTeam, 'Flamengo');
  assert.equal(merged.u3, undefined);

  const teams = listKnownTeams();
  assert.ok(teams.includes('Vasco') && teams.includes('Atlético-MG'));
  assert.deepEqual(teams, [...teams].sort((a, b) => a.localeCompare(b, 'pt-BR')));
});

test('campeoes: agrupa por temporada (mais recente primeiro) e ordena o podio', async () => {
  const { groupChampions } = await import('../src/services/champions.ts');
  const rows = [
    { season_key: '2026', position: 2, user_id: 'u2', player_name: 'Vice', points: '694', exact_hits: 15, near_misses: 76, bets_count: 187 },
    { season_key: '2027', position: 1, user_id: null, player_name: 'Novo', points: 100, exact_hits: 1, near_misses: 2, bets_count: 3 },
    { season_key: '2026', position: 1, user_id: 'u1', player_name: 'Campeao', points: 748, exact_hits: 29, near_misses: 61, bets_count: 176 },
    { season_key: '2026', position: 3, user_id: 'u3', player_name: ' ', points: 1 }
  ];
  const result = groupChampions(rows, [{ key: '2026', name: 'Brasileirão 2026' }]);
  assert.deepEqual(result.map((season) => season.seasonKey), ['2027', '2026']);
  assert.equal(result[0].seasonName, 'Temporada 2027');
  assert.equal(result[1].seasonName, 'Brasileirão 2026');
  assert.deepEqual(result[1].podium.map((entry) => `${entry.position}:${entry.name}:${entry.points}`), ['1:Campeao:748', '2:Vice:694']);
  assert.equal(result[0].podium[0].userId, null);
  assert.deepEqual(groupChampions([]), []);
});

test('ajuda: rotas, pontos e Coins lidos das configuracoes, novidades uma vez', async () => {
  const { parseRouteFromHash, parseHelpTopic } = await import('../src/app/routes.ts');
  const { scoringRules, coinRewards, shouldShowWhatsNew, CURRENT_RELEASE, isHelpTopic } = await import('../src/services/help.ts');

  assert.equal(parseRouteFromHash('#/ajuda', false), 'ajuda');
  assert.equal(parseRouteFromHash('#/ajuda/desafios', false), 'ajuda');
  assert.equal(parseRouteFromHash('#/admin', false), 'jogos');
  assert.equal(parseHelpTopic('#/ajuda/desafios'), 'desafios');
  assert.equal(parseHelpTopic('#/coins/desafios'), '');
  assert.equal(isHelpTopic('loja'), true);
  assert.equal(isHelpTopic('xyz'), false);

  const rules = scoringRules({ id: 'default', exactScorePoints: 10, nearMissPoints: 6, correctResultPoints: 5, wrongPoints: 0, nearMissGoalDiff: 1, bonusMultiplier: 2, bonusEnabled: true });
  assert.deepEqual(rules.map((row) => row.points), ['10 pontos', '6 pontos', '0 pontos', '2x os pontos']);
  const noBonus = scoringRules({ id: 'default', exactScorePoints: 10, nearMissPoints: 1, correctResultPoints: 5, wrongPoints: 0, nearMissGoalDiff: 1, bonusMultiplier: 2, bonusEnabled: false });
  assert.equal(noBonus.length, 3);
  assert.equal(noBonus[1].points, '1 ponto');

  const rewards = coinRewards({ initialBalance: 100, firstPlaceReward: 1000, secondPlaceReward: 750, thirdPlaceReward: 0, exactScoreReward: 50, bonusExactScoreReward: 100, fullRoundParticipationReward: 200 });
  assert.equal(rewards.find((row) => row.label === '1º lugar da rodada')?.amount, '1.000 Coins');
  assert.equal(rewards.some((row) => row.label === '3º lugar da rodada'), false);

  assert.equal(shouldShowWhatsNew(null), true);
  assert.equal(shouldShowWhatsNew('versao-antiga'), true);
  assert.equal(shouldShowWhatsNew(CURRENT_RELEASE.id), false);
  assert.equal(shouldShowWhatsNew(null, { id: 'x', slides: [] }), false);
});
