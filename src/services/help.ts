/**
 * Ajuda e novidades: conteudo e regras puras (sem banco), para poder testar.
 * Numeros de pontos e Coins NAO ficam escritos aqui: a pagina le as
 * configuracoes atuais e monta o texto com as funcoes abaixo.
 */

export type HelpTopic = 'pontuacao' | 'coins' | 'desafios' | 'conquistas' | 'loja' | 'tabela' | 'app';

export const HELP_TOPICS: Array<{ id: HelpTopic; title: string; icon: string }> = [
  { id: 'pontuacao', title: 'Pontuação e ranking', icon: 'bi-bullseye' },
  { id: 'coins', title: 'WDD Coins', icon: 'bi-coin' },
  { id: 'desafios', title: 'Desafios', icon: 'bi-lightning-charge' },
  { id: 'conquistas', title: 'Conquistas', icon: 'bi-award' },
  { id: 'loja', title: 'Loja, avatar e visual', icon: 'bi-bag' },
  { id: 'tabela', title: 'Tabela e galeria de campeões', icon: 'bi-table' },
  { id: 'app', title: 'App no celular', icon: 'bi-phone' }
];

export function isHelpTopic(value: string): value is HelpTopic {
  return HELP_TOPICS.some((topic) => topic.id === value);
}

const fmt = (value: number) => Number(value || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const pts = (value: number) => `${fmt(value)} ${Number(value) === 1 ? 'ponto' : 'pontos'}`;

export interface ScoringRuleRow {
  label: string;
  example: string;
  points: string;
}

/** Linhas da tabela de pontos, com os valores configurados agora. */
export function scoringRules(settings: BolaoScoringSettings): ScoringRuleRow[] {
  const rows: ScoringRuleRow[] = [
    { label: 'Placar exato (cravada)', example: 'Palpite 2x1, jogo 2x1', points: pts(settings.exactScorePoints) },
    { label: 'Resultado certo (na trave)', example: 'Palpite 2x1, jogo 3x0', points: pts(settings.nearMissPoints) },
    { label: 'Errou o resultado', example: 'Palpite 2x1, jogo 1x1', points: pts(settings.wrongPoints) }
  ];
  if (settings.bonusEnabled && Number(settings.bonusMultiplier) > 1) {
    rows.push({
      label: 'Jogo bônus da rodada',
      example: 'Vale para cravada e na trave',
      points: `${fmt(settings.bonusMultiplier)}x os pontos`
    });
  }
  return rows;
}

export interface CoinRewardSettings {
  initialBalance: number;
  firstPlaceReward: number;
  secondPlaceReward: number;
  thirdPlaceReward: number;
  exactScoreReward: number;
  bonusExactScoreReward: number;
  fullRoundParticipationReward: number;
}

/** Como ganhar Coins em cada rodada, com os valores da temporada. */
export function coinRewards(settings: CoinRewardSettings): Array<{ label: string; amount: string }> {
  const coins = (value: number) => `${fmt(value)} Coins`;
  return [
    { label: '1º lugar da rodada', amount: coins(settings.firstPlaceReward) },
    { label: '2º lugar da rodada', amount: coins(settings.secondPlaceReward) },
    { label: '3º lugar da rodada', amount: coins(settings.thirdPlaceReward) },
    { label: 'Cada placar exato', amount: coins(settings.exactScoreReward) },
    { label: 'Placar exato no jogo bônus (a mais)', amount: coins(settings.bonusExactScoreReward) },
    { label: 'Palpite em todos os jogos da rodada', amount: coins(settings.fullRoundParticipationReward) }
  ].filter((row) => !row.amount.startsWith('0 '));
}

/* ---------- Novidades (pop-up uma vez por versao) ---------- */

export interface WhatsNewSlide {
  icon: string;
  title: string;
  text: string;
}

export interface WhatsNewRelease {
  /** Muda so quando houver novidade para o participante (nao a cada versao do app). */
  id: string;
  slides: WhatsNewSlide[];
}

export const WHATS_NEW_STORAGE_KEY = 'bolao_wdd_whats_new_seen';

export const CURRENT_RELEASE: WhatsNewRelease = {
  id: '2027-01',
  slides: [
    {
      icon: 'bi-stars',
      title: 'Bem-vindo ao Bolão 2027',
      text: 'O bolão está de cara nova. Seu usuário e sua senha continuam os mesmos, e agora dá para instalar o app no celular (veja em Perfil).'
    },
    {
      icon: 'bi-coin',
      title: 'WDD Coins',
      text: 'Você ganha Coins pelo pódio de cada rodada, por placar exato e por palpitar em todos os jogos. O saldo não zera de uma temporada para outra.'
    },
    {
      icon: 'bi-lightning-charge',
      title: 'Desafios',
      text: 'Desafie outro participante valendo Coins: duelo da rodada, "termino em 1º" ou duelo no jogo bônus. O resultado sai sozinho quando a rodada fecha.'
    },
    {
      icon: 'bi-award',
      title: 'Conquistas, loja e avatar',
      text: 'Conquistas liberam itens de futebol na loja. Escolha seu time do coração, equipe moldura, selo e título, e apareça diferente no ranking.'
    },
    {
      icon: 'bi-question-circle',
      title: 'Ficou com dúvida?',
      text: 'Toque no "?" no topo da tela, ou nos "?" ao lado de cada parte do app, para ver como tudo funciona.'
    }
  ]
};

/** Mostra o pop-up se a pessoa ainda nao viu esta versao de novidades. */
export function shouldShowWhatsNew(seenId: string | null | undefined, release: WhatsNewRelease = CURRENT_RELEASE): boolean {
  return release.slides.length > 0 && seenId !== release.id;
}
