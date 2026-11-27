import { useCallback, useState } from 'react';
import { requireSupabase } from '../services/supabase';

export interface CoinStoreItem {
  id: string;
  code: string;
  name: string;
  description: string;
  itemType: string;
  price: number;
  rarity: string;
  previewValue: string;
  isActive: boolean;
  sortOrder: number;
  /** Conquista que libera o item (Fase 12); null = livre. */
  unlockAchievement: string | null;
}

export interface CoinUserItem {
  id: string;
  itemId: string;
  /** Codigo do item (igual em todas as temporadas): itens sao permanentes (Fase 10). */
  itemCode: string;
  /** Temporada em que foi comprado. */
  seasonKey: string;
  itemName: string;
  itemType: string;
  previewValue: string;
  rarity: string;
  purchasedAt: string;
  isEquipped: boolean;
}

function readNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapStoreItem(row: Record<string, unknown>): CoinStoreItem {
  return {
    id: String(row.id),
    code: String(row.code || ''),
    name: String(row.name || ''),
    description: String(row.description || ''),
    itemType: String(row.item_type || ''),
    price: readNumber(row.price),
    rarity: String(row.rarity || 'comum'),
    previewValue: String(row.preview_value || ''),
    isActive: Boolean(row.is_active),
    sortOrder: readNumber(row.sort_order),
    unlockAchievement: row.unlock_achievement ? String(row.unlock_achievement) : null
  };
}

function mapUserItem(row: Record<string, unknown>): CoinUserItem {
  const item = (row.item && typeof row.item === 'object' ? row.item : {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    itemId: String(row.item_id || ''),
    itemCode: String(item.code || ''),
    itemName: String(item.name || ''),
    itemType: String(item.item_type || ''),
    previewValue: String(item.preview_value || ''),
    rarity: String(item.rarity || ''),
    seasonKey: String(row.season_key || ''),
    purchasedAt: String(row.purchased_at || ''),
    isEquipped: Boolean(row.is_equipped)
  };
}

export function useCoinStore(userId: string, seasonKey: string) {
  const [items, setItems] = useState<CoinStoreItem[]>([]);
  const [inventory, setInventory] = useState<CoinUserItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [purchasingItemId, setPurchasingItemId] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setInventory([]);
      setHasLoaded(true);
      return;
    }
    if (!seasonKey) return;

    setLoading(true);
    setError('');
    setMessage('');

    try {
      const supabaseClient = requireSupabase();

      const [itemsResult, inventoryResult] = await Promise.all([
        supabaseClient
          .from('coin_store_items')
          .select('id, code, name, description, item_type, price, rarity, preview_value, is_active, sort_order, unlock_achievement')
          .eq('season_key', seasonKey)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        // Itens sao permanentes: todas as temporadas, com o codigo do item.
        supabaseClient
          .from('coin_user_items')
          .select('id, item_id, season_key, purchased_at, is_equipped, item:coin_store_items(code, name, item_type, preview_value, rarity)')
          .eq('user_id', userId)
          .order('purchased_at', { ascending: false })
      ]);

      if (itemsResult.error) throw itemsResult.error;
      if (inventoryResult.error) throw inventoryResult.error;

      setItems((itemsResult.data || []).map(mapStoreItem));
      setInventory((inventoryResult.data || []).map(mapUserItem));
      setHasLoaded(true);
    } catch (err) {
      console.error('Erro ao carregar loja WDD Coins:', err);
      setError(err instanceof Error ? err.message : 'Não foi possível carregar a loja.');
    } finally {
      setLoading(false);
    }
  }, [seasonKey, userId]);

  /** Usar ou remover um item do inventario (Fase 13). */
  const setEquipped = useCallback(async (userItemId: string, equip: boolean) => {
    setError('');
    setMessage('');
    try {
      const supabaseClient = requireSupabase();
      const { error: rpcError } = equip
        ? await supabaseClient.rpc('equip_store_item', { p_user_item_id: userItemId })
        : await supabaseClient.rpc('unequip_store_item', { p_user_item_id: userItemId });
      if (rpcError) throw rpcError;
      window.dispatchEvent(new Event('bolao:cosmetics-changed'));
      // Recarrega antes da mensagem: o load limpa as mensagens.
      await load();
      setMessage(equip ? 'Item em uso. Todos já veem no ranking e nos desafios.' : 'Item removido.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível alterar o item.');
    }
  }, [load]);

  const purchase = useCallback(async (item: CoinStoreItem) => {
    setPurchasingItemId(item.id);
    setError('');
    setMessage('');

    try {
      const supabaseClient = requireSupabase();

      const { error: purchaseError } = await supabaseClient.rpc('purchase_coin_store_item', {
        p_season_key: seasonKey,
        p_item_id: item.id
      });

      if (purchaseError) throw purchaseError;

      setMessage(`${item.name} comprado com sucesso.`);
      await load();
      return true;
    } catch (err) {
      console.error('Erro ao comprar item WDD Coins:', err);
      setError(err instanceof Error ? err.message : 'Não foi possível comprar o item.');
      return false;
    } finally {
      setPurchasingItemId('');
    }
  }, [load, seasonKey]);

  return {
    items,
    inventory,
    loading,
    purchasingItemId,
    error,
    message,
    hasLoaded,
    load,
    purchase,
    setEquipped
  };
}
