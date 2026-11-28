/** Admin da loja (Fase 14): regras puras do formulario de item. Mesmas regras do banco. */

export const STORE_SLOTS: Array<{ value: string; label: string }> = [
  { value: 'profile_avatar', label: 'Avatar (no lugar do escudo)' },
  { value: 'profile_frame', label: 'Moldura (anel no avatar)' },
  { value: 'profile_badge', label: 'Selo (ao lado do nome)' },
  { value: 'profile_title', label: 'Título (embaixo do nome)' },
  { value: 'match_card_skin', label: 'Visual do card de jogo' }
];

export const STORE_RARITIES: Array<{ value: string; label: string }> = [
  { value: 'comum', label: 'Comum' },
  { value: 'raro', label: 'Raro' },
  { value: 'epico', label: 'Épico' },
  { value: 'lendario', label: 'Lendário' }
];

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const IMAGE_MAX_BYTES = 1024 * 1024;

export interface StoreItemForm {
  id: string;
  code: string;
  name: string;
  description: string;
  itemType: string;
  rarity: string;
  price: string;
  previewValue: string;
  sortOrder: string;
  isActive: boolean;
  unlockAchievement: string;
}

export function emptyStoreItemForm(): StoreItemForm {
  return {
    id: '', code: '', name: '', description: '', itemType: 'profile_badge', rarity: 'comum',
    price: '100', previewValue: '#f2c14e', sortOrder: '100', isActive: true, unlockAchievement: ''
  };
}

/** "Bola de Ouro 2027!" -> "bola_de_ouro_2027" (codigo do item, igual em todas as temporadas). */
export function slugifyCode(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function isColorValue(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

/** Lista de problemas (vazia = pode salvar). */
export function validateStoreItemForm(form: StoreItemForm, existingCodes: string[]): string[] {
  const problems: string[] = [];
  if (!form.name.trim()) problems.push('Informe o nome do item.');
  if (!form.description.trim()) problems.push('Informe a descrição.');
  if (!/^[a-z0-9_]{3,60}$/.test(form.code)) problems.push('Código: 3 a 60 caracteres, só letras minúsculas, números e _.');
  else if (!form.id && existingCodes.includes(form.code)) problems.push(`Já existe um item com o código ${form.code} nesta temporada.`);
  if (!STORE_SLOTS.some((slot) => slot.value === form.itemType)) problems.push('Escolha o espaço do item.');
  if (!STORE_RARITIES.some((rarity) => rarity.value === form.rarity)) problems.push('Escolha a raridade.');
  const price = Number(form.price);
  if (!Number.isInteger(price) || price < 0) problems.push('Preço: número inteiro, zero ou mais.');
  const order = Number(form.sortOrder);
  if (!Number.isInteger(order)) problems.push('Ordem: número inteiro.');
  if (!form.previewValue.trim()) problems.push('Escolha uma cor ou envie uma imagem.');
  return problems;
}

/** Arquivo de imagem aceito? '' = sim. */
export function validateImageFile(file: { type: string; size: number }): string {
  if (!IMAGE_TYPES.includes(file.type)) return 'Imagem em PNG, JPG ou WEBP.';
  if (file.size > IMAGE_MAX_BYTES) return 'Imagem de até 1 MB.';
  return '';
}

export function formToRow(form: StoreItemForm, seasonKey: string): Record<string, unknown> {
  return {
    ...(form.id ? { id: form.id } : {}),
    season_key: seasonKey,
    code: form.code,
    name: form.name.trim(),
    description: form.description.trim(),
    item_type: form.itemType,
    rarity: form.rarity,
    price: Number(form.price),
    preview_value: form.previewValue.trim(),
    sort_order: Number(form.sortOrder),
    is_active: form.isActive,
    unlock_achievement: form.unlockAchievement || null
  };
}

export function rowToForm(row: Record<string, unknown>): StoreItemForm {
  return {
    id: String(row.id ?? ''),
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    description: String(row.description ?? ''),
    itemType: String(row.item_type ?? 'profile_badge'),
    rarity: String(row.rarity ?? 'comum'),
    price: String(row.price ?? 0),
    previewValue: String(row.preview_value ?? ''),
    sortOrder: String(row.sort_order ?? 0),
    isActive: row.is_active !== false,
    unlockAchievement: row.unlock_achievement ? String(row.unlock_achievement) : ''
  };
}
