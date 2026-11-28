/**
 * Visual dos participantes (Fase 13): o que cada um esta usando. Regras puras.
 * Espacos: moldura (avatar), selo (ao lado do nome), titulo (embaixo do nome)
 * e visual do card (nos proprios cards de jogo).
 */

export interface Cosmetic {
  itemType: string;
  code: string;
  name: string;
  previewValue: string;
  rarity: string;
}

export interface PlayerCosmetics {
  /** Item do espaco "Avatar" (fica no lugar do escudo/iniciais). */
  avatar?: Cosmetic;
  /** Time do coracao (escudo no avatar quando nao ha item de avatar). */
  favoriteTeam?: string;
  frame?: Cosmetic;
  badge?: Cosmetic;
  title?: Cosmetic;
  skin?: Cosmetic;
}

export const COSMETICS_CHANGED_EVENT = 'bolao:cosmetics-changed';

type CosmeticSlot = 'avatar' | 'frame' | 'badge' | 'title' | 'skin';

const SLOT_BY_TYPE: Record<string, CosmeticSlot> = {
  profile_avatar: 'avatar',
  profile_frame: 'frame',
  profile_badge: 'badge',
  profile_title: 'title',
  match_card_skin: 'skin'
};

export function slotOf(itemType: string): CosmeticSlot | null {
  return SLOT_BY_TYPE[itemType] || null;
}

/** Linhas de get_equipped_cosmetics -> { userId: { frame, badge, title, skin } }. */
export function groupCosmetics(rows: Array<Record<string, unknown>>): Record<string, PlayerCosmetics> {
  const result: Record<string, PlayerCosmetics> = {};
  rows.forEach((row) => {
    const userId = String(row.user_id ?? '');
    const slot = slotOf(String(row.item_type ?? ''));
    if (!userId || !slot) return;
    result[userId] = result[userId] || {};
    result[userId][slot] = {
      itemType: String(row.item_type ?? ''),
      code: String(row.code ?? ''),
      name: String(row.name ?? ''),
      previewValue: String(row.preview_value ?? ''),
      rarity: String(row.rarity ?? '')
    };
  });
  return result;
}

/** Texto do titulo. Itens com titulo proprio; os demais usam o nome do item. */
const TITLE_TEXT: Record<string, string> = {
  title_referee_whistle: 'Provocador'
};

export function titleText(title: Cosmetic | undefined): string {
  if (!title) return '';
  return TITLE_TEXT[title.code] || title.name;
}

export function isImageValue(value: string): boolean {
  return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(value) || value.startsWith('/assets/');
}

/** Cor do item (preview_value '#rrggbb'); '' se for imagem ou vazio. */
export function colorOf(cosmetic: Cosmetic | undefined): string {
  const value = cosmetic?.previewValue || '';
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : '';
}

/** Visual do card: o "Card Bônus Iluminado" vale so para jogos bônus; os demais, para todos. */
export function skinAppliesTo(skin: Cosmetic | undefined, match: Pick<BolaoMatch, 'isBonus'>): boolean {
  if (!skin) return false;
  if (skin.code === 'card_bonus_glow') return Boolean(match.isBonus);
  return true;
}

/** Icone dos avatares sem imagem (os criados pelo admin com imagem usam a imagem). */
const AVATAR_ICONS: Record<string, string> = {
  avatar_golden_ball: 'bi-dribbble',
  avatar_round_trophy: 'bi-trophy-fill'
};

export function avatarIcon(avatar: Cosmetic): string {
  return AVATAR_ICONS[avatar.code] || 'bi-star-fill';
}

/** Mescla o time do coracao (get_favorite_teams) no visual de cada participante. */
export function withFavoriteTeams(byUser: Record<string, PlayerCosmetics>, rows: Array<Record<string, unknown>>): Record<string, PlayerCosmetics> {
  const result: Record<string, PlayerCosmetics> = { ...byUser };
  rows.forEach((row) => {
    const userId = String(row.user_id ?? '');
    const team = String(row.favorite_team ?? '').trim();
    if (!userId || !team) return;
    result[userId] = { ...(result[userId] || {}), favoriteTeam: team };
  });
  return result;
}

/** Iniciais para o avatar ("Ana Paula" -> "AP"). */
export function initialsOf(name: string): string {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}
