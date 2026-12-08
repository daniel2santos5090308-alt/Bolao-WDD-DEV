// Fluxos principais do app contra o Supabase simulado (tests/e2e/support/mockSupabase.js).
const { test, expect } = require('@playwright/test');
const { installMockSupabase, PASSWORD, brasiliaDate } = require('./support/mockSupabase');

test.describe('login', () => {
  test('senha errada mostra erro em português', async ({ page, context }) => {
    await installMockSupabase(context);
    await page.goto('/');

    await page.locator('#username').fill('ana');
    await page.locator('#password').fill('senha-errada');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.getByRole('alert')).toHaveText('Usuário ou senha incorretos.');
  });

  test('conta desativada mostra o motivo no login', async ({ page, context }) => {
    const state = await installMockSupabase(context);
    state.users.find((user) => user.id === 'u1').active = false;
    await page.goto('/');
    await page.locator('#username').fill('ana');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert')).toHaveText('Conta desativada. Fale com o administrador do bolão.');
  });

  test('botão mostra e oculta a senha', async ({ page, context }) => {
    await installMockSupabase(context);
    await page.goto('/');
    await page.locator('#password').fill('segredo');
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ocultar senha' }).click();
    await expect(page.locator('#password')).toHaveAttribute('type', 'password');
  });

  test('participante entra e cai na rodada atual', async ({ page, context }) => {
    await installMockSupabase(context);
    await page.goto('/');

    await page.locator('#username').fill('ana');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.getByRole('heading', { name: 'Rodada 3' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Saldo de WDD Coins/ })).toBeVisible();
    await expect(page.locator('.brand__text small')).toHaveText('Brasileirão 2027');
  });

  test('admin entra direto no painel e não tem carteira', async ({ page, context }) => {
    await installMockSupabase(context);
    await page.goto('/');

    await page.locator('#username').fill('admin');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.getByRole('heading', { name: 'Painel admin' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Saldo de WDD Coins/ })).toHaveCount(0);
  });

  test('endereços antigos redirecionam para o app', async ({ page, context }) => {
    await installMockSupabase(context);
    await page.goto('/login.html');
    await expect(page.locator('#loginForm')).toBeVisible();
  });
});

test.describe('participante', () => {
  test('salva palpites em lote', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/jogos');
    await expect(page.getByRole('heading', { name: 'Rodada 3' })).toBeVisible();

    // Placar vazio: o primeiro toque em + marca 0.
    const firstMatch = page.locator('.match-row').first();
    await firstMatch.getByRole('button', { name: /^Aumentar gols/ }).first().click();
    await firstMatch.getByRole('button', { name: /^Aumentar gols/ }).first().click();
    await firstMatch.getByRole('button', { name: /^Aumentar gols/ }).last().click();

    await expect(page.getByText('1 palpite não salvo')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar palpites' }).click();

    await expect(page.getByText('1 palpite não salvo')).toHaveCount(0);
    expect(state.savedBets).toHaveLength(1);
    expect(state.savedBets[0]).toMatchObject({ user_id: 'u1', match_id: 'r3m0', score_home: 1, score_away: 0, pick: 'home' });
  });

  test('palpite de outra rodada continua na barra e é salvo junto', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/jogos');
    await expect(page.getByRole('heading', { name: 'Rodada 3' })).toBeVisible();

    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).first().click();
    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).last().click();
    await page.getByRole('button', { name: 'Próxima rodada' }).click();
    await expect(page.getByRole('heading', { name: 'Rodada 4' })).toBeVisible();
    await expect(page.getByText('1 palpite não salvo (1 em outra rodada)')).toBeVisible();

    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).first().click();
    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).last().click();
    await expect(page.getByText('2 palpites não salvos (1 em outra rodada)')).toBeVisible();
    await page.getByRole('button', { name: 'Salvar palpites' }).click();

    await expect(page.getByText(/palpites? não salvos?/)).toHaveCount(0);
    expect(state.savedBets.map((bet) => bet.match_id).sort()).toEqual(['r3m0', 'r4m0']);
  });

  test('pergunta antes de trocar de tela com palpite não salvo', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/jogos');
    await expect(page.getByRole('heading', { name: 'Rodada 3' })).toBeVisible();
    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).first().click();
    await page.locator('.match-row').first().getByRole('button', { name: /^Aumentar gols/ }).last().click();

    const nav = page.getByRole('navigation', { name: 'Navegação principal' }).filter({ visible: true }).first();
    page.once('dialog', (dialog) => dialog.dismiss());
    await nav.getByRole('button', { name: 'Ranking' }).click();
    await expect(page.getByText('1 palpite não salvo')).toBeVisible();
    await expect(page).toHaveTitle('Jogos · Bolão WDD');

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('1 palpite não salvo');
      return dialog.accept();
    });
    await nav.getByRole('button', { name: 'Ranking' }).click();
    await expect(page.getByRole('heading', { name: 'Ranking', level: 1 })).toBeVisible();
    await expect(page).toHaveTitle('Ranking · Bolão WDD');
  });

  test('tabela: nome do time em uma linha (sem quebrar no celular)', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/classificacao');
    const names = page.locator('.standings-table .team-badge__name');
    await expect(names.first()).toBeVisible();
    const boxes = await names.evaluateAll((elements) => elements.map((element) => {
      const style = getComputedStyle(element);
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
      return { text: element.textContent, height: element.getBoundingClientRect().height, lineHeight };
    }));
    expect(boxes.length).toBeGreaterThan(10);
    for (const box of boxes) expect(box.height, `${box.text} quebrou em mais de uma linha`).toBeLessThan(box.lineHeight * 1.5);
  });

  test('jogo fechado mostra os palpites da galera', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    // Rodada 2 ja encerrada (r2m0: 2 x 1, jogo bonus)
    state.savedBets.push(
      { user_id: 'u2', match_id: 'r2m0', pick: 'home', score_home: 2, score_away: 1 },
      { user_id: 'u3', match_id: 'r2m0', pick: 'draw', score_home: 0, score_away: 0 }
    );
    await page.goto('/#/jogos');
    await expect(page.getByRole('heading', { name: 'Rodada 3' })).toBeVisible();
    await expect(page.locator('.match-row__others')).toHaveCount(0);

    await page.getByRole('button', { name: 'Rodada anterior' }).click();
    await expect(page.getByRole('heading', { name: 'Rodada 2' })).toBeVisible();
    const others = page.locator('.match-row__others').first();
    await others.getByText('Palpites da galera (2)').click();
    const bruno = others.locator('li', { hasText: 'Bruno' });
    await expect(bruno.getByText('2 x 1')).toBeVisible();
    await expect(bruno.getByText('Cravada')).toBeVisible();
    await expect(others.locator('li', { hasText: 'Carla' }).getByText('0 x 0')).toBeVisible();
    await expect(others.locator('li').first()).toContainText('Bruno');
  });

  test('ranking mostra a ordem do banco', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/ranking');
    const podium = page.locator('main');
    await expect(podium.getByText('Bruno').first()).toBeVisible();
    await expect(podium.getByText('96').first()).toBeVisible();
  });

  test('Coins carrega loja e extrato ao abrir, com rótulos em português', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/coins');

    await expect(page.locator('.store-item-card', { hasText: 'Selo Cravador' }).getByText('Selo de perfil · Raro')).toBeVisible();
    await expect(page.getByText('Visual do card de jogo · Épico')).toBeVisible();
    await expect(page.getByText('Saldo inicial da temporada')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Carregar loja' })).toHaveCount(0);
  });

  test('item comprado em outra temporada aparece como adquirido na loja', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    // Comprado em 2026 (outro id, mesmo codigo do item da loja atual)
    state.userItems.push({ id: 'ui-old', user_id: 'u1', item_id: 'old-i1', season_key: '2026', purchased_at: '2026-10-01T12:00:00Z', is_equipped: false, item: { code: 'badge_cravador' } });
    await page.goto('/#/coins');
    const card = page.locator('.store-item-card', { hasText: 'Selo Cravador' }).first();
    await expect(card.getByText('Adquirido')).toBeVisible();
    const other = page.locator('.store-item-card', { hasText: 'Card Bônus Iluminado' }).first();
    await expect(other.getByText('Adquirido')).toHaveCount(0);
  });

  test('desafia outro participante na rodada (teto de 30% conferido antes)', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/jogos');
    const panel = page.getByLabel('Desafios da rodada');
    await expect(panel.getByText('Nenhum desafio nesta rodada. Que tal provocar alguém?')).toBeVisible();

    await panel.getByRole('button', { name: 'Desafiar' }).click();
    await panel.getByLabel('Adversário').selectOption({ label: 'Bruno' });
    await expect(panel.getByText('Até 39 (30% do seu saldo disponível)')).toBeVisible();

    await panel.getByLabel('Valor (WDD Coins)').fill('50');
    await panel.getByRole('button', { name: 'Enviar desafio' }).click();
    await expect(panel.getByText('Valor acima do limite: até 30% do saldo disponível (39 WDD Coins).')).toBeVisible();
    expect(state.calls.filter((call) => call.endsWith('/rpc/create_challenge'))).toHaveLength(0);

    await panel.getByLabel('Valor (WDD Coins)').fill('30');
    await panel.getByRole('button', { name: 'Enviar desafio' }).click();
    await expect(panel.getByText('Desafio enviado para Bruno.', { exact: false })).toBeVisible();
    await expect(panel.locator('.challenge-card', { hasText: 'Bruno' }).getByText('Aguardando resposta')).toBeVisible();
    expect(state.challenges[0]).toMatchObject({ challenger_id: 'u1', opponent_id: 'u2', stake: 30, kind: 'round_duel', round_id: 'r3' });
  });

  test('desafiado vê o aviso no menu e aceita', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u2' });
    state.challenges.push({ id: 'ch-1', season_key: '2027', round_id: 'r3', kind: 'round_duel', challenger_id: 'u1', opponent_id: 'u2', stake: 30, match_id: null, status: 'pending', winner_id: null, result: {}, created_at: '2027-02-01T12:00:00Z' });
    await page.goto('/#/jogos');
    const nav = page.getByRole('navigation', { name: 'Navegação principal' }).filter({ visible: true }).first();
    await expect(nav.getByRole('button', { name: 'Jogos, 1 desafio para você' })).toBeVisible();

    const card = page.locator('.challenge-card', { hasText: 'Ana' });
    await expect(card.getByText('Aguardando resposta')).toBeVisible();
    await card.getByRole('button', { name: 'Aceitar' }).click();
    await expect(card.getByText('Valendo')).toBeVisible();
    expect(state.challenges[0].status).toBe('accepted');
    await expect(nav.getByRole('button', { name: 'Jogos', exact: true })).toBeVisible();
  });

  test('conquistas: item de futebol bloqueado até a conquista sair', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/coins');
    const achievements = page.getByLabel('Conquistas');
    await expect(achievements.getByText('Paredão')).toBeVisible();
    await expect(achievements.getByRole('progressbar', { name: 'Paredão: 1 de 3' })).toBeVisible();

    const glove = page.locator('.store-item-card', { hasText: 'Luva de Goleiro' });
    await expect(glove.getByText('Libera com: Paredão (Acertar 3 empates 0x0) · 1/3')).toBeVisible();
    await expect(glove.getByRole('button', { name: 'Bloqueado' })).toBeDisabled();

    state.achievements[1] = { ...state.achievements[1], progress: 3, unlocked: true };
    await page.reload();
    await expect(page.getByLabel('Conquistas').locator('.achievement-card', { hasText: 'Paredão' }).getByText('Liberada')).toBeVisible();
    await expect(page.locator('.store-item-card', { hasText: 'Luva de Goleiro' }).getByRole('button', { name: 'Comprar' })).toBeEnabled();
  });

  test('ranking mostra moldura, selo e título de quem está usando', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    state.equipped.push(
      { user_id: 'u2', item_type: 'profile_frame', code: 'frame_golden_boot', name: 'Chuteira de Ouro', preview_value: '#f2c14e', rarity: 'epico' },
      { user_id: 'u2', item_type: 'profile_badge', code: 'badge_goalkeeper_glove', name: 'Luva de Goleiro', preview_value: '#3fcf7f', rarity: 'raro' },
      { user_id: 'u2', item_type: 'profile_title', code: 'title_referee_whistle', name: 'Apito do Árbitro', preview_value: '#b8c7bd', rarity: 'comum' }
    );
    await page.goto('/#/ranking');
    const bruno = page.locator('.ranking-table tr', { hasText: 'Bruno' });
    await expect(bruno.locator('.player-avatar.has-frame')).toBeVisible();
    await expect(bruno.getByText('Selo: Luva de Goleiro')).toBeAttached();
    await expect(bruno.locator('.player__title')).toHaveText('Provocador');
    await expect(page.locator('.ranking-table tr', { hasText: 'Carla' }).locator('.player-avatar.has-frame')).toHaveCount(0);
  });

  test('inventário: usar item equipa e mostra no visual', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    state.userItems.push(
      { id: 'ui-1', user_id: 'u1', item_id: 'i1', season_key: '2027', purchased_at: '2027-02-01T12:00:00Z', is_equipped: false, item: { code: 'badge_cravador', name: 'Selo Cravador', item_type: 'profile_badge', preview_value: '/assets/store/cravador_de_placar_512.png', rarity: 'raro' } },
      { id: 'ui-2', user_id: 'u1', item_id: 'i9', season_key: '2027', purchased_at: '2027-02-02T12:00:00Z', is_equipped: false, item: { code: 'card_shirt_10', name: 'Camisa 10', item_type: 'match_card_skin', preview_value: '#e5484d', rarity: 'epico' } }
    );
    await page.goto('/#/coins');
    await page.getByRole('button', { name: 'Usar Selo Cravador' }).click();
    await expect(page.getByText('Item em uso. Todos já veem no ranking e nos desafios.')).toBeVisible();
    await expect(page.locator('.inventory-row', { hasText: 'Selo Cravador' }).getByText('Em uso')).toBeVisible();
    expect(state.equipped).toEqual([expect.objectContaining({ user_id: 'u1', code: 'badge_cravador' })]);

    await page.getByRole('button', { name: 'Usar Camisa 10' }).click();
    await expect(page.locator('.inventory-row', { hasText: 'Camisa 10' }).getByText('Em uso')).toBeVisible();
    await page.goto('/#/jogos');
    await expect(page.locator('.match-row.match-row--skinned').first()).toBeVisible();
    await expect(page.locator('.match-row')).toHaveCount(await page.locator('.match-row--skinned').count());
  });

  test('vitrine: perfil mostra itens em uso e o extrato mostra conquistas de outro participante', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    state.achievements[0] = { ...state.achievements[0], progress: 3, unlocked: true };
    state.equipped.push({ user_id: 'u1', item_type: 'profile_frame', code: 'frame_golden_boot', name: 'Chuteira de Ouro', preview_value: '#f2c14e', rarity: 'epico' });
    await page.goto('/#/perfil');
    const showcase = page.getByLabel('Vitrine');
    await expect(showcase.getByText('1 de 2 conquistas liberadas', { exact: false })).toBeVisible();
    await expect(showcase.locator('li', { hasText: 'Moldura' }).getByText('Chuteira de Ouro')).toBeVisible();

    await page.goto('/#/ranking');
    await page.locator('.ranking-table').getByRole('button', { name: /Bruno/ }).click();
    const modal = page.getByRole('dialog');
    await expect(modal.getByLabel('Conquistas liberadas').getByText('Matador')).toBeVisible();
  });

  test('ranking mostra os destaques da temporada', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    state.challenges.push({ id: 'ch-9', season_key: '2027', round_id: 'r2', kind: 'round_duel', challenger_id: 'u3', opponent_id: 'u2', stake: 40, match_id: null, status: 'settled', winner_id: 'u3', result: {}, created_at: '2027-02-01T12:00:00Z' });
    await page.goto('/#/ranking');
    const panel = page.getByLabel('Destaques da temporada');
    const scorer = panel.locator('.highlight-card', { hasText: 'Maior cravador' });
    await expect(scorer.getByText('Bruno')).toBeVisible();
    await expect(scorer.getByText('4 cravadas')).toBeVisible();
    const king = panel.locator('.highlight-card', { hasText: 'Rei dos desafios' });
    await expect(king.getByText('Carla')).toBeVisible();
    await expect(king.getByText('1 desafio vencido · +40 WDD Coins')).toBeVisible();

    await page.getByLabel('Escolher ranking').selectOption({ label: 'Rodada 1' });
    await expect(page.getByLabel('Destaques da temporada')).toHaveCount(0);
  });

  test('avatar: time do coração vira escudo e item de avatar fica por cima', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    // Escudos: imagem de teste no lugar dos sites externos (rota mais nova tem prioridade)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    await context.route(/^https:\/\/(ssl\.gstatic\.com|upload\.wikimedia\.org|cdn\.prod\.website-files\.com)\//, (route) => route.fulfill({ contentType: 'image/png', body: png }));
    state.favoriteTeams.push({ user_id: 'u3', favorite_team: 'Santos' });
    state.equipped.push({ user_id: 'u2', item_type: 'profile_avatar', code: 'avatar_golden_ball', name: 'Bola de Ouro', preview_value: '#f2c14e', rarity: 'epico' });

    await page.goto('/#/perfil');
    await page.getByLabel('Time do coração').selectOption('Vasco');
    await expect(page.getByText('Vasco é o seu time. O escudo já aparece no seu avatar.')).toBeVisible();
    expect(state.favoriteTeams).toContainEqual({ user_id: 'u1', favorite_team: 'Vasco' });
    await expect(page.locator('.section-hero .player-avatar.has-team img')).toBeVisible();

    await page.goto('/#/ranking');
    await expect(page.locator('.ranking-table tr', { hasText: 'Bruno' }).locator('.player-avatar.has-avatar .bi-dribbble')).toBeVisible();
    await expect(page.locator('.ranking-table tr', { hasText: 'Carla' }).locator('.player-avatar.has-team img')).toBeVisible();
  });

  test('sair volta para o login', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/perfil');
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page.locator('#loginForm')).toBeVisible();
  });
});

test.describe('admin', () => {
  test('cria e ativa a temporada seguinte', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await expect(page.getByText('Brasileirão 2027').first()).toBeVisible();

    await page.getByRole('button', { name: 'Temporadas' }).click();
    const list = page.locator('.admin-panel', { has: page.getByRole('heading', { name: 'Temporadas' }) });
    await expect(list.locator('.season-row')).toHaveCount(2);
    await expect(list.locator('.season-row', { hasText: 'Brasileirão 2027' }).getByText('Ativa')).toBeVisible();

    await page.getByLabel('Ano', { exact: true }).fill('2028');
    await page.getByRole('button', { name: 'Criar temporada' }).click();
    await expect(page.getByText('Temporada Brasileirão 2028 criada.')).toBeVisible();
    const row2028 = list.locator('.season-row', { hasText: 'Brasileirão 2028' });
    await expect(row2028).toBeVisible();

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('Brasileirão 2027 será encerrada hoje');
      return dialog.accept();
    });
    await row2028.getByRole('button', { name: 'Ativar' }).click();

    // Recarrega e passa a mostrar 2028
    await expect(page.locator('.brand__text small')).toHaveText('Brasileirão 2028');
    expect(state.seasons.find((season) => season.is_active).key).toBe('2028');
  });

  test('ano inválido não chega ao banco', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Temporadas' }).click();
    await page.getByLabel('Ano', { exact: true }).fill('2027');
    await page.getByRole('button', { name: 'Criar temporada' }).click();
    await expect(page.getByText('A temporada 2027 já existe.')).toBeVisible();
    expect(state.calls.filter((call) => call.endsWith('/rpc/create_season'))).toHaveLength(0);
  });

  test('importa a tabela por CSV com prévia, remarcação e rodada nova', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Importar jogos' }).click();

    const br = (offset) => { const iso = brasiliaDate(offset); return `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`; };
    const csv = [
      'rodada;data;hora;mandante;visitante',
      `4;${br(10)};20:00;Sao Paulo;Gremio`,
      `5;${br(16)};19:00;Flamengo;Vasco da Gama`,
      `5;${br(16)};21:30;Santos;Novo Clube FC`
    ].join('\n');
    await page.getByLabel('CSV da tabela de jogos').fill(csv);
    await page.getByRole('button', { name: 'Pré-visualizar' }).click();

    const preview = page.getByLabel('Prévia da importação');
    await expect(preview).toContainText('1 rodada nova');
    await expect(preview).toContainText('2 jogos novos');
    await expect(preview).toContainText('1 remarcação');
    await expect(preview).toContainText('São Paulo x Grêmio');
    await expect(preview).toContainText('Novo Clube FC');

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Importar', exact: true }).click();
    await expect(page.getByText('Importação concluída: 1 rodada nova, 2 jogos novos, 1 remarcação.')).toBeVisible();

    expect(state.rounds.find((round) => round.number === 5)).toMatchObject({ name: 'Rodada 5', season_key: '2027' });
    expect(state.matches.find((match) => match.id === 'r4m0')).toMatchObject({ match_date: brasiliaDate(10), match_time: '20:00', home_team: 'São Paulo' });
    expect(state.matches.filter((match) => match.home_team === 'Flamengo' && match.away_team === 'Vasco')).toHaveLength(1);
  });

  test('cria participante com usuário sugerido e senha provisória', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Participantes' }).click();
    const list = page.locator('.admin-panel', { has: page.getByRole('heading', { name: 'Participantes', exact: true }) });
    await expect(list.locator('.participant-row')).toHaveCount(4);

    await page.getByLabel('Nome', { exact: true }).fill('Diego Souza');
    await expect(page.getByRole('textbox', { name: /^Usuário/ })).toHaveValue('diego.souza');
    const password = await page.getByLabel('Senha provisória').inputValue();
    expect(password).toHaveLength(8);

    await page.getByRole('button', { name: 'Criar participante' }).click();
    await expect(page.getByText(`usuário "diego.souza" e senha "${password}"`)).toBeVisible();
    await expect(list.locator('.participant-row', { hasText: 'Diego Souza' })).toBeVisible();
    expect(state.users.find((user) => user.username === 'diego.souza')).toMatchObject({ name: 'Diego Souza', role: 'user' });
    expect(state.calls).toContain('POST /rest/v1/rpc/initialize_coin_wallets_for_season');
  });

  test('função admin-users não publicada mostra o que fazer', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'admin' });
    // Rota mais recente tem prioridade: simula o Supabase sem a Edge Function
    await context.route('**/functions/v1/admin-users', (route) => route.fulfill({
      status: 404,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' })
    }));
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Participantes' }).click();
    await page.getByLabel('Nome', { exact: true }).fill('Diego Souza');
    await page.getByRole('button', { name: 'Criar participante' }).click();
    await expect(page.getByText('A função admin-users não está publicada neste ambiente do Supabase.', { exact: false })).toBeVisible();
  });

  test('troca a senha e desativa um participante', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Participantes' }).click();
    const ana = page.locator('.participant-row', { hasText: '@ana' });

    await ana.getByRole('button', { name: 'Nova senha' }).click();
    const newPassword = await page.getByLabel('Nova senha de Ana').inputValue();
    await ana.getByRole('button', { name: 'Salvar senha' }).click();
    await expect(page.getByText(`Nova senha de Ana: "${newPassword}"`)).toBeVisible();
    expect(state.passwordResets).toEqual([{ userId: 'u1', password: newPassword }]);

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('Desativar Ana?');
      return dialog.accept();
    });
    await ana.getByRole('button', { name: 'Desativar' }).click();
    await expect(ana.getByText('Desativado')).toBeVisible();
    await expect(ana.getByRole('button', { name: 'Reativar' })).toBeVisible();
    expect(state.users.find((user) => user.id === 'u1').active).toBe(false);
  });

  test('loja: admin cria item liberado por conquista e tira item da loja', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Loja', exact: true }).click();
    const form = page.getByLabel('Formulário do item');
    await form.getByLabel('Nome', { exact: true }).fill('Bola de Ouro');
    await expect(form.getByRole('textbox', { name: /^Código/ })).toHaveValue('bola_de_ouro');
    await form.getByLabel('Descrição', { exact: true }).fill('Selo dourado para quem crava muito.');
    await form.getByRole('combobox', { name: /^Liberado por/ }).selectOption({ label: 'Paredão (Acertar 3 empates 0x0)' });
    await form.getByRole('button', { name: 'Criar item' }).click();
    await expect(page.getByText('Item Bola de Ouro criado em Brasileirão 2027.')).toBeVisible();
    expect(state.storeItems.find((item) => item.code === 'bola_de_ouro')).toMatchObject({ season_key: '2027', unlock_achievement: 'zero_zero_3', item_type: 'profile_badge', is_active: true });
    await expect(page.getByLabel('Catálogo da loja').locator('.store-admin-row', { hasText: 'Bola de Ouro' })).toContainText('Paredão');

    await page.getByRole('button', { name: 'Tirar da loja Selo Cravador' }).click();
    await expect(page.getByLabel('Catálogo da loja').locator('.store-admin-row', { hasText: 'Selo Cravador' }).getByText('Fora da loja')).toBeVisible();
    expect(state.storeItems.find((item) => item.code === 'badge_cravador').is_active).toBe(false);
  });

  test('loja: item já comprado não pode ser excluído', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    state.userItems.push({ id: 'ui-x', user_id: 'u1', item_id: 'i1', season_key: '2027', purchased_at: '2027-02-01T12:00:00Z', is_equipped: false, item: { code: 'badge_cravador' } });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Loja', exact: true }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Excluir Selo Cravador' }).click();
    await expect(page.getByText('Este item já foi comprado por alguém: desative em vez de excluir.')).toBeVisible();
    expect(state.storeItems.some((item) => item.id === 'i1')).toBe(true);
  });

  test('classificação automática: admin vê a tabela calculada e pode passar para manual', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');
    await page.getByRole('button', { name: 'Classificação', exact: true }).click();
    const panel = page.getByLabel('Modo da classificação');
    await expect(panel.getByRole('heading', { name: 'Classificação automática' })).toBeVisible();
    await expect(page.getByLabel('Classificação calculada').locator('.standings-table')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Atualização via CSV' })).toHaveCount(0);

    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('classificação manual');
      return dialog.accept();
    });
    await panel.getByRole('button', { name: 'Usar modo manual' }).click();
    await expect(panel.getByRole('heading', { name: 'Classificação manual' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Atualização via CSV' })).toBeVisible();
    expect(state.seasons.find((season) => season.key === '2027').standings_mode).toBe('manual');
  });

  test('galeria de campeões mostra o pódio das temporadas encerradas', async ({ page, context }) => {
    const state = await installMockSupabase(context, { loggedInAs: 'u1' });
    state.champions.push(
      { season_key: '2026', position: 1, user_id: null, player_name: 'Campeão Antigo', points: 748, exact_hits: 29, near_misses: 61, bets_count: 176 },
      { season_key: '2026', position: 2, user_id: null, player_name: 'Vice Antigo', points: 694, exact_hits: 15, near_misses: 76, bets_count: 187 }
    );
    await page.goto('/#/ranking');
    const gallery = page.getByLabel('Galeria de campeões');
    await expect(gallery.getByRole('heading', { name: 'Brasileirão 2026' })).toBeVisible();
    const champion = gallery.locator('.champions__entry--1');
    await expect(champion).toContainText('Campeão Antigo');
    await expect(champion).toContainText('748');
    await expect(gallery.locator('.champions__entry--2')).toContainText('Vice Antigo');

    await page.getByLabel('Escolher ranking').selectOption({ index: 1 });
    await expect(page.getByLabel('Galeria de campeões')).toHaveCount(0);
  });

  test('novidades aparecem uma vez e levam à Ajuda', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1', showWhatsNew: true });
    await page.goto('/#/jogos');
    const dialog = page.getByRole('dialog', { name: 'Bem-vindo ao Bolão 2027' });
    await expect(dialog).toBeVisible();
    for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: 'Próximo' }).click();
    await expect(page.getByRole('dialog', { name: 'Ficou com dúvida?' })).toBeVisible();
    await page.getByRole('button', { name: 'Abrir a Ajuda' }).click();
    await expect(page.getByRole('heading', { name: 'Como funciona o bolão' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Como funciona o bolão' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('ajuda mostra a pontuação configurada e os "?" abrem a seção certa', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'u1' });
    await page.goto('/#/jogos');
    await page.getByRole('button', { name: 'Ajuda', exact: true }).click();
    await page.getByText('Pontuação e ranking').click();
    const scoring = page.locator('#ajuda-pontuacao');
    await expect(scoring.getByRole('row', { name: /Resultado certo/ })).toContainText('6 pontos');
    await expect(scoring.getByRole('row', { name: /Placar exato/ })).toContainText('10 pontos');

    await page.goto('/#/coins');
    await page.getByRole('link', { name: 'Ajuda: conquistas' }).click();
    await expect(page).toHaveURL(/#\/ajuda\/conquistas$/);
    await expect(page.locator('#ajuda-conquistas')).toHaveAttribute('open', '');
    await expect(page.locator('#ajuda-loja')).not.toHaveAttribute('open', '');
  });

  test('lista de jogos abre na rodada atual', async ({ page, context }) => {
    await installMockSupabase(context, { loggedInAs: 'admin' });
    await page.goto('/#/admin');

    const panel = page.locator('.admin-panel', { has: page.getByRole('heading', { name: 'Jogos cadastrados' }) });
    await expect(panel.locator('select').first()).toHaveValue('r3');
    await expect(panel.locator('.admin-match-row')).toHaveCount(6);
  });
});
