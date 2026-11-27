import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { CoinTransaction } from '../hooks/useCoinTransactions';
import { useCoinTransactions } from '../hooks/useCoinTransactions';
import type { CoinStoreItem } from '../hooks/useCoinStore';
import { useCoinStore } from '../hooks/useCoinStore';
import { getOwnedItemCodes } from '../services/coinInventory';
import { useAchievements } from '../hooks/useAchievements';
import { getItemLock, progressPercent, type ItemLock } from '../services/achievementRules';
import type { AppRoute } from '../app/routes';
import { getItemTypeLabel, getRarityLabel } from '../services/coinLabels';

interface CoinsPageProps {
  currentUser: BolaoUser;
  seasonKey: string;
  availableBalance: number;
  lockedBalance: number;
  walletLoading: boolean;
  walletError: string;
  onNavigate(route: AppRoute): void;
  onWalletRefresh(): Promise<void>;
}

function formatDate(value: string): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
}

function formatAmount(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString('pt-BR')}`;
}

function getTransactionTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    initial_balance: 'Bônus de boas-vindas',
    round_reward: 'Recompensa da rodada',
    bonus_reward: 'Bônus',
    full_round_reward: 'Participação completa',
    admin_adjustment: 'Ajuste admin',
    purchase: 'Compra',
    challenge_lock: 'Desafio: Coins bloqueadas',
    challenge_release: 'Desafio: Coins devolvidas',
    challenge_reward: 'Desafio ganho',
    challenge_loss: 'Desafio perdido',
    reversal: 'Estorno',
    season_carry_in: 'Saldo trazido da temporada anterior',
    season_carry_out: 'Saldo levado para a nova temporada'
  };

  return labels[type] || type || 'Movimentação';
}

function TransactionRow({ transaction }: { transaction: CoinTransaction }) {
  const isCredit = transaction.amount > 0;

  return (
    <div className="coin-transaction">
      <div>
        <strong>{transaction.description}</strong>
        <span>{getTransactionTypeLabel(transaction.transactionType)} | {formatDate(transaction.createdAt)}</span>
      </div>
      <div className={isCredit ? 'coin-amount coin-amount--credit' : 'coin-amount coin-amount--debit'}>
        {formatAmount(transaction.amount)}
      </div>
    </div>
  );
}

function isImagePreview(value: string): boolean {
  return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(value) || value.startsWith('/assets/');
}

function StoreItemCard({ item, owned, lock, availableBalance, purchasing, onPurchase }: { item: CoinStoreItem; owned: boolean; lock: ItemLock | null; availableBalance: number; purchasing: boolean; onPurchase(item: CoinStoreItem): void }) {
  const canBuy = !owned && !lock && availableBalance >= item.price && !purchasing;
  const hasImagePreview = isImagePreview(item.previewValue);

  return (
    <article className={`store-item-card${lock && !owned ? ' is-locked' : ''}`}>
      <div className={hasImagePreview ? 'store-item-card__preview store-item-card__preview--image' : 'store-item-card__preview'} style={!hasImagePreview && item.previewValue ? { '--item-color': item.previewValue } as CSSProperties : undefined}>
        {hasImagePreview ? <img src={item.previewValue} alt="" loading="lazy" /> : <span>{item.name.slice(0, 2).toUpperCase()}</span>}
      </div>
      <div className="store-item-card__body">
        <div>
          <span className="store-item-card__meta">{[getItemTypeLabel(item.itemType), getRarityLabel(item.rarity)].filter(Boolean).join(' · ')}</span>
          <h3>{item.name}</h3>
          <p>{item.description}</p>
          {lock && !owned ? (
            <p className="store-item-card__lock"><i className="bi bi-lock-fill" aria-hidden="true" /> Libera com: {lock.text}</p>
          ) : null}
        </div>
        <div className="store-item-card__footer">
          <strong>{item.price.toLocaleString('pt-BR')} coins</strong>
          {owned ? (
            <span className="store-owned-badge">Adquirido</span>
          ) : lock ? (
            <button type="button" disabled>Bloqueado</button>
          ) : (
            <button type="button" onClick={() => onPurchase(item)} disabled={!canBuy}>
              {purchasing ? 'Comprando...' : availableBalance >= item.price ? 'Comprar' : 'Saldo insuficiente'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function CoinsPage({
  currentUser,
  seasonKey,
  availableBalance,
  lockedBalance,
  walletLoading,
  walletError,
  onWalletRefresh
}: CoinsPageProps) {
  const transactions = useCoinTransactions(currentUser.id, seasonKey);
  const store = useCoinStore(currentUser.id, seasonKey);
  const achievements = useAchievements(currentUser.id);
  const [transactionFilter, setTransactionFilter] = useState<'all' | 'credit' | 'debit'>('all');
  const totalBalance = availableBalance + lockedBalance;
  const loadedTransactions = transactions.transactions;
  // Itens permanentes (Fase 10): comprado em qualquer temporada conta como adquirido.
  const ownedItemCodes = useMemo(() => getOwnedItemCodes(store.inventory, store.items), [store.inventory, store.items]);
  const creditTotal = useMemo(() => loadedTransactions.filter((transaction) => transaction.amount > 0).reduce((sum, transaction) => sum + transaction.amount, 0), [loadedTransactions]);
  const debitTotal = useMemo(() => loadedTransactions.filter((transaction) => transaction.amount < 0).reduce((sum, transaction) => sum + Math.abs(transaction.amount), 0), [loadedTransactions]);
  const filteredTransactions = useMemo(() => {
    if (transactionFilter === 'credit') return loadedTransactions.filter((transaction) => transaction.amount > 0);
    if (transactionFilter === 'debit') return loadedTransactions.filter((transaction) => transaction.amount < 0);
    return loadedTransactions;
  }, [loadedTransactions, transactionFilter]);

  // Loja e extrato carregam ao abrir a tela (3 consultas pequenas, so nesta tela).
  const loadStore = store.load;
  const loadTransactions = transactions.load;
  useEffect(() => {
    void loadStore();
    void loadTransactions();
  }, [loadStore, loadTransactions]);

  async function handlePurchase(item: CoinStoreItem) {
    const success = await store.purchase(item);
    if (!success) return;

    await onWalletRefresh();
    if (transactions.hasLoaded) await transactions.load();
  }

  return (
    <section className="coins-page">
      <div className="coins-hero">
        <div>
          <span className="eyebrow">WDD Coins</span>
          <h1>Carteira e extrato</h1>
          <p>Seu saldo, a loja e tudo o que entrou e saiu nesta temporada.</p>
        </div>
      </div>

      <div className="coin-summary-grid">
        <article className="coin-summary-card">
          <span>Saldo disponível</span>
          <strong>{walletLoading ? '...' : availableBalance.toLocaleString('pt-BR')}</strong>
        </article>
        <article className="coin-summary-card">
          <span>Saldo bloqueado</span>
          <strong>{walletLoading ? '...' : lockedBalance.toLocaleString('pt-BR')}</strong>
        </article>
        <article className="coin-summary-card">
          <span>Total</span>
          <strong>{walletLoading ? '...' : totalBalance.toLocaleString('pt-BR')}</strong>
        </article>
      </div>

      {walletError ? <div className="error-banner">{walletError}</div> : null}

      <section className="coin-ledger" aria-label="Conquistas">
        <header>
          <div>
            <h2>Conquistas</h2>
            <p>Calculadas pelo sistema. Cada conquista libera um item de futebol na loja.</p>
          </div>
        </header>
        {achievements.error ? <div className="error-banner">{achievements.error}</div> : null}
        <ul className="achievement-grid">
          {achievements.achievements.map((achievement) => (
            <li key={achievement.code} className={`achievement-card${achievement.unlocked ? ' is-unlocked' : ''}`}>
              <div className="achievement-card__head">
                <strong>{achievement.name}</strong>
                {achievement.unlocked ? <span className="chip chip--open">Liberada</span> : <span className="muted-text">{achievement.progress}/{achievement.goal}</span>}
              </div>
              <span className="achievement-card__desc">{achievement.description}</span>
              <div className="progress" role="progressbar" aria-label={`${achievement.name}: ${achievement.progress} de ${achievement.goal}`} aria-valuemin={0} aria-valuemax={achievement.goal} aria-valuenow={achievement.progress}>
                <span style={{ width: `${progressPercent(achievement)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="coin-ledger">
        <header>
          <div>
            <h2>Loja WDD</h2>
            <p>Itens visuais comprados com WDD Coins. Itens de futebol são liberados por conquistas.</p>
          </div>
          <button type="button" onClick={store.load} disabled={store.loading}>
            {store.loading ? 'Carregando...' : 'Atualizar loja'}
          </button>
        </header>

        {store.error ? <div className="error-banner">{store.error}</div> : null}
        {store.message ? <div className="inline-feedback">{store.message}</div> : null}

        {!store.hasLoaded ? (
          <div className="empty-state">{store.error ? 'Loja indisponível no momento.' : 'Carregando a loja...'}</div>
        ) : (
          <div className="store-layout">
            <div>
              <div className="store-section-title">
                <h3>Itens disponíveis</h3>
                <span>{store.items.length.toLocaleString('pt-BR')} itens</span>
              </div>
              {store.items.length === 0 ? (
                <div className="empty-state">Nenhum item ativo na loja.</div>
              ) : (
                <div className="store-grid">
                  {store.items.map((item) => (
                    <StoreItemCard
                      key={item.id}
                      item={item}
                      owned={ownedItemCodes.has(item.code)}
                      lock={getItemLock(item.unlockAchievement, achievements.achievements)}
                      availableBalance={availableBalance}
                      purchasing={store.purchasingItemId === item.id}
                      onPurchase={handlePurchase}
                    />
                  ))}
                </div>
              )}
            </div>
            <aside className="inventory-panel">
              <h3>Meu inventário</h3>
              {store.inventory.length === 0 ? (
                <p>Nenhum item adquirido ainda.</p>
              ) : (
                <>
                <div className="inventory-list">
                  {store.inventory.map((inventoryItem) => {
                    const item = store.items.find((storeItem) => storeItem.id === inventoryItem.itemId);
                    const name = inventoryItem.itemName || item?.name || 'Item adquirido';
                    const type = inventoryItem.itemType || item?.itemType || '';
                    return (
                      <div key={inventoryItem.id} className={`inventory-row${inventoryItem.isEquipped ? ' is-equipped' : ''}`}>
                        <div>
                          <strong>{name}</strong>
                          <span>{type ? getItemTypeLabel(type) : 'Inventário'}</span>
                        </div>
                        {inventoryItem.isEquipped ? (
                          <div className="inventory-row__actions">
                            <span className="chip chip--open">Em uso</span>
                            <button type="button" onClick={() => store.setEquipped(inventoryItem.id, false)} aria-label={`Remover ${name}`}>Remover</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => store.setEquipped(inventoryItem.id, true)} aria-label={`Usar ${name}`}>Usar</button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="inventory-hint">Um item por espaço: moldura, selo, título e visual do card. Usar um item troca o anterior do mesmo espaço.</p>
                </>
              )}
            </aside>
          </div>
        )}
      </section>

      <section className="coin-ledger">
        <header>
          <div>
            <h2>Extrato</h2>
            <p>Prêmios, compras e ajustes da temporada, do mais recente para o mais antigo.</p>
          </div>
          <button type="button" onClick={transactions.load} disabled={transactions.loading}>
            {transactions.loading ? 'Carregando...' : 'Atualizar extrato'}
          </button>
        </header>

        {transactions.error ? <div className="error-banner">{transactions.error}</div> : null}
        {!transactions.hasLoaded ? (
          <div className="empty-state">{transactions.error ? 'Extrato indisponível no momento.' : 'Carregando o extrato...'}</div>
        ) : loadedTransactions.length === 0 ? (
          <div className="empty-state">Nenhuma movimentação registrada ainda.</div>
        ) : (
          <>
            <div className="coin-ledger-summary">
              <span><strong>{loadedTransactions.length}</strong> movimentações</span>
              <span><strong>{creditTotal.toLocaleString('pt-BR')}</strong> coins recebidas</span>
              <span><strong>{debitTotal.toLocaleString('pt-BR')}</strong> coins utilizadas</span>
            </div>
            <div className="coin-filter-tabs">
              <button type="button" className={transactionFilter === 'all' ? 'is-active' : ''} onClick={() => setTransactionFilter('all')}>Todos</button>
              <button type="button" className={transactionFilter === 'credit' ? 'is-active' : ''} onClick={() => setTransactionFilter('credit')}>Créditos</button>
              <button type="button" className={transactionFilter === 'debit' ? 'is-active' : ''} onClick={() => setTransactionFilter('debit')}>Débitos</button>
            </div>
            {filteredTransactions.length === 0 ? (
              <div className="empty-state">Nenhuma movimentação neste filtro.</div>
            ) : (
              <div className="coin-transaction-list">
                {filteredTransactions.map((transaction) => (
                  <TransactionRow key={transaction.id} transaction={transaction} />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </section>
  );
}
