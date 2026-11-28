import { useCallback, useEffect, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import { getItemTypeLabel, getRarityLabel } from '../services/coinLabels';
import { isImageValue } from '../services/cosmetics';
import {
  deleteCatalogItem,
  listAchievementOptions,
  listCatalog,
  saveCatalogItem,
  setCatalogItemActive,
  uploadItemImage,
  type CatalogRow
} from '../services/storeAdmin';
import {
  emptyStoreItemForm,
  isColorValue,
  rowToForm,
  slugifyCode,
  STORE_RARITIES,
  STORE_SLOTS,
  validateStoreItemForm,
  type StoreItemForm
} from '../services/storeAdminRules';

interface StoreAdminProps {
  seasonKey: string;
  seasonName: string;
  onNotify(text: string): void;
  onFail(text: string): void;
}

function Preview({ value, name }: { value: string; name: string }) {
  if (isImageValue(value)) return <span className="store-preview"><img src={value} alt="" /></span>;
  const style = isColorValue(value) ? ({ '--item-color': value } as CSSProperties) : undefined;
  return <span className="store-preview store-preview--color" style={style}>{(name || '?').slice(0, 2).toUpperCase()}</span>;
}

/**
 * Aba "Loja" do admin (Fase 14): catalogo da temporada ativa. Itens novos
 * entram so nesta temporada; a proxima temporada copia o catalogo ao ser criada.
 */
export function StoreAdmin({ seasonKey, seasonName, onNotify, onFail }: StoreAdminProps) {
  const [items, setItems] = useState<CatalogRow[]>([]);
  const [achievements, setAchievements] = useState<Array<{ code: string; label: string }>>([]);
  const [form, setForm] = useState<StoreItemForm>(emptyStoreItemForm());
  const [codeTouched, setCodeTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  // O Admin recria onFail a cada render; a ref evita recarregar sem parar.
  const failRef = useRef(onFail);
  failRef.current = onFail;

  const load = useCallback(async () => {
    if (!seasonKey) return;
    try {
      const [catalog, options] = await Promise.all([listCatalog(seasonKey), listAchievementOptions()]);
      setItems(catalog);
      setAchievements(options);
    } catch (err) {
      failRef.current(err instanceof Error ? err.message : 'Não foi possível carregar a loja.');
    }
  }, [seasonKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const isNew = !form.id;
  const set = (patch: Partial<StoreItemForm>) => setForm((current) => ({ ...current, ...patch }));

  function edit(row: CatalogRow) {
    setForm(rowToForm(row.raw));
    setCodeTouched(true);
    setProblems([]);
  }

  function reset() {
    setForm(emptyStoreItemForm());
    setCodeTouched(false);
    setProblems([]);
  }

  async function handleImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      set({ previewValue: await uploadItemImage(file, form.code) });
      onNotify('Imagem enviada. Salve o item para usar.');
    } catch (err) {
      onFail(err instanceof Error ? err.message : 'Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const found = validateStoreItemForm(form, items.map((item) => item.code));
    setProblems(found);
    if (found.length) return;
    setBusy(true);
    try {
      await saveCatalogItem(form, seasonKey);
      onNotify(isNew ? `Item ${form.name} criado em ${seasonName}.` : `Item ${form.name} atualizado.`);
      reset();
      await load();
    } catch (err) {
      onFail(err instanceof Error ? err.message : 'Não foi possível salvar o item.');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: CatalogRow) {
    setBusy(true);
    try {
      await setCatalogItemActive(row.id, !row.isActive);
      onNotify(row.isActive ? `${row.name} saiu da loja (quem comprou continua com ele).` : `${row.name} voltou para a loja.`);
      await load();
    } catch (err) {
      onFail(err instanceof Error ? err.message : 'Não foi possível alterar o item.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: CatalogRow) {
    if (!window.confirm(`Excluir ${row.name}? Só dá para excluir item que ninguém comprou.`)) return;
    setBusy(true);
    try {
      await deleteCatalogItem(row.id);
      onNotify(`${row.name} excluído.`);
      if (form.id === row.id) reset();
      await load();
    } catch (err) {
      onFail(err instanceof Error ? err.message : 'Não foi possível excluir o item.');
    } finally {
      setBusy(false);
    }
  }

  const achievementLabel = (code: string | null) => achievements.find((item) => item.code === code)?.label || code || '';

  return (
    <div className="admin-two-col">
      <section className="admin-panel" aria-label="Catálogo da loja">
        <header>
          <div>
            <h2>Catálogo de {seasonName}</h2>
            <p>Itens inativos saem da loja, mas quem comprou continua com eles.</p>
          </div>
        </header>
        <div className="admin-list">
          {items.length === 0 ? <div className="admin-list-row"><span>Nenhum item nesta temporada.</span></div> : null}
          {items.map((row) => (
            <div key={row.id} className={`admin-list-row store-admin-row${row.isActive ? '' : ' is-inactive'}`}>
              <Preview value={row.previewValue} name={row.name} />
              <div className="store-admin-row__info">
                <strong>{row.name}</strong>
                <span>{getItemTypeLabel(row.itemType)} · {getRarityLabel(row.rarity)} · {row.price.toLocaleString('pt-BR')} coins</span>
                {row.unlockAchievement ? <span><i className="bi bi-lock-fill" aria-hidden="true" /> {achievementLabel(row.unlockAchievement)}</span> : null}
                {row.isActive ? null : <span className="chip chip--locked">Fora da loja</span>}
              </div>
              <div className="store-admin-row__actions">
                <button type="button" onClick={() => edit(row)} disabled={busy} aria-label={`Editar ${row.name}`}>Editar</button>
                <button type="button" onClick={() => toggle(row)} disabled={busy} aria-label={`${row.isActive ? 'Tirar da loja' : 'Voltar para a loja'} ${row.name}`}>
                  {row.isActive ? 'Tirar da loja' : 'Voltar para a loja'}
                </button>
                <button type="button" onClick={() => remove(row)} disabled={busy} aria-label={`Excluir ${row.name}`}>Excluir</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="admin-panel" aria-label="Formulário do item">
        <header>
          <div>
            <h2>{isNew ? 'Novo item' : `Editar ${form.name}`}</h2>
            <p>Vale para {seasonName}. A próxima temporada copia o catálogo quando for criada.</p>
          </div>
        </header>
        <form className="admin-fields-grid" onSubmit={handleSave}>
          <label className="admin-field">
            <span>Nome</span>
            <input value={form.name} onChange={(event) => set({ name: event.target.value, ...(codeTouched ? {} : { code: slugifyCode(event.target.value) }) })} required />
          </label>
          <label className="admin-field">
            <span>Código</span>
            <input value={form.code} onChange={(event) => { setCodeTouched(true); set({ code: event.target.value.toLowerCase() }); }} disabled={!isNew} spellCheck={false} />
            <small>Igual em todas as temporadas; não muda depois de criado.</small>
          </label>
          <label className="admin-field admin-field--wide">
            <span>Descrição</span>
            <input value={form.description} onChange={(event) => set({ description: event.target.value })} required />
          </label>
          <label className="admin-field">
            <span>Espaço</span>
            <select value={form.itemType} onChange={(event) => set({ itemType: event.target.value })}>
              {STORE_SLOTS.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}
            </select>
          </label>
          <label className="admin-field">
            <span>Raridade</span>
            <select value={form.rarity} onChange={(event) => set({ rarity: event.target.value })}>
              {STORE_RARITIES.map((rarity) => <option key={rarity.value} value={rarity.value}>{rarity.label}</option>)}
            </select>
          </label>
          <label className="admin-field">
            <span>Preço (WDD Coins)</span>
            <input value={form.price} onChange={(event) => set({ price: event.target.value.replace(/\D/g, '') })} inputMode="numeric" />
          </label>
          <label className="admin-field">
            <span>Ordem na loja</span>
            <input value={form.sortOrder} onChange={(event) => set({ sortOrder: event.target.value.replace(/[^\d-]/g, '') })} inputMode="numeric" />
          </label>
          <label className="admin-field">
            <span>Liberado por</span>
            <select value={form.unlockAchievement} onChange={(event) => set({ unlockAchievement: event.target.value })}>
              <option value="">Livre (qualquer um compra)</option>
              {achievements.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
            </select>
          </label>
          <div className="admin-field">
            <span>Visual</span>
            <div className="store-visual-field">
              <Preview value={form.previewValue} name={form.name} />
              <input type="color" value={isColorValue(form.previewValue) ? form.previewValue : '#f2c14e'} onChange={(event) => set({ previewValue: event.target.value })} aria-label="Cor do item" />
              <label className="file-button">
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImage} disabled={uploading} />
                {uploading ? 'Enviando…' : 'Enviar imagem'}
              </label>
            </div>
            <small>Cor ou imagem PNG/JPG/WEBP de até 1 MB.</small>
          </div>
          <label className="admin-field admin-field--check">
            <input type="checkbox" checked={form.isActive} onChange={(event) => set({ isActive: event.target.checked })} />
            <span>À venda na loja</span>
          </label>
          {problems.length ? (
            <div className="banner banner--error admin-field--wide import-list" role="alert">
              <ul>{problems.map((text) => <li key={text}>{text}</li>)}</ul>
            </div>
          ) : null}
          <div className="admin-panel__actions">
            <button type="submit" className="primary-button" disabled={busy || uploading}>{isNew ? 'Criar item' : 'Salvar alterações'}</button>
            {isNew ? null : <button type="button" onClick={reset}>Cancelar</button>}
          </div>
        </form>
      </section>
    </div>
  );
}
