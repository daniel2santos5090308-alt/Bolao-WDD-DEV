/** Admin da loja (Fase 14): leitura e gravacao do catalogo da temporada ativa e envio de imagens. */
import { requireSupabase } from './supabase.ts';
import { formToRow, validateImageFile, type StoreItemForm } from './storeAdminRules.ts';

export const STORE_BUCKET = 'store-items';

export interface CatalogRow {
  id: string;
  code: string;
  name: string;
  itemType: string;
  rarity: string;
  price: number;
  previewValue: string;
  sortOrder: number;
  isActive: boolean;
  unlockAchievement: string | null;
  raw: Record<string, unknown>;
}

function toCatalogRow(row: Record<string, unknown>): CatalogRow {
  return {
    id: String(row.id),
    code: String(row.code ?? ''),
    name: String(row.name ?? ''),
    itemType: String(row.item_type ?? ''),
    rarity: String(row.rarity ?? ''),
    price: Number(row.price ?? 0),
    previewValue: String(row.preview_value ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active !== false,
    unlockAchievement: row.unlock_achievement ? String(row.unlock_achievement) : null,
    raw: row
  };
}

/** Catalogo completo da temporada (o admin ve tambem os inativos). */
export async function listCatalog(seasonKey: string): Promise<CatalogRow[]> {
  const { data, error } = await requireSupabase()
    .from('coin_store_items')
    .select('id, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement')
    .eq('season_key', seasonKey)
    .order('sort_order', { ascending: true });
  if (error) throw new Error('Não foi possível carregar o catálogo.');
  return ((data || []) as Array<Record<string, unknown>>).map(toCatalogRow);
}

export async function listAchievementOptions(): Promise<Array<{ code: string; label: string }>> {
  const { data, error } = await requireSupabase().from('coin_achievements').select('code, name, description').order('sort_order');
  if (error) return [];
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    code: String(row.code),
    label: `${row.name} (${row.description})`
  }));
}

function friendly(error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === '23505') return 'Já existe um item com esse código nesta temporada.';
  if (error.code === '23503') return 'Este item já foi comprado por alguém: desative em vez de excluir.';
  if (error.code === '23514') return 'Algum campo está fora das regras (espaço, raridade, código ou preço).';
  return error.message || fallback;
}

export async function saveCatalogItem(form: StoreItemForm, seasonKey: string): Promise<void> {
  const client = requireSupabase();
  const row = formToRow(form, seasonKey);
  const { error } = form.id
    ? await client.from('coin_store_items').update(row).eq('id', form.id)
    : await client.from('coin_store_items').insert(row);
  if (error) throw new Error(friendly(error, 'Não foi possível salvar o item.'));
}

export async function setCatalogItemActive(id: string, active: boolean): Promise<void> {
  const { error } = await requireSupabase().from('coin_store_items').update({ is_active: active }).eq('id', id);
  if (error) throw new Error(friendly(error, 'Não foi possível alterar o item.'));
}

export async function deleteCatalogItem(id: string): Promise<void> {
  const { error } = await requireSupabase().from('coin_store_items').delete().eq('id', id);
  if (error) throw new Error(friendly(error, 'Não foi possível excluir o item.'));
}

/** Envia a imagem para o Storage e devolve a URL publica (vai em preview_value). */
export async function uploadItemImage(file: File, code: string): Promise<string> {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${code || 'item'}-${Date.now().toString(36)}.${extension}`;
  const storage = requireSupabase().storage.from(STORE_BUCKET);
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`Não foi possível enviar a imagem: ${error.message}`);
  return storage.getPublicUrl(path).data.publicUrl;
}
