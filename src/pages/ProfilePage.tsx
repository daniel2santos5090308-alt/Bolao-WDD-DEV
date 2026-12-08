import { useEffect, useState } from 'react';
import { HelpLink } from '../components/HelpLink';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { PlayerName } from '../components/PlayerName';
import { AchievementList } from '../components/AchievementList';
import { useAchievements } from '../hooks/useAchievements';
import { useCosmetics } from '../app/CosmeticsContext';
import { COSMETICS_CHANGED_EVENT, titleText } from '../services/cosmetics';
import { listKnownTeams } from '../services/teams';
import { requireSupabase } from '../services/supabase';
import type { FormEvent } from 'react';
import { updatePasswordWithCurrent } from '../services/auth';

interface ProfilePageProps {
  currentUser: BolaoUser;
}

export function ProfilePage({ currentUser }: ProfilePageProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function handlePasswordChange(event: FormEvent) {
    event.preventDefault();
    setMessage('');
    setError('');

    if (newPassword.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('A confirmação da senha não confere.');
      return;
    }

    setSaving(true);
    try {
      const success = await updatePasswordWithCurrent(currentPassword, newPassword);
      if (!success) throw new Error('Senha atual inválida ou falha ao salvar.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Senha atualizada com sucesso.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar a senha.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page-stack">
      <div className="section-hero">
        <div>
          <span className="eyebrow">Perfil</span>
          <h1><PlayerName userId={currentUser.id} name={currentUser.name} size="lg" /></h1>
          <p>Gerencie seus dados de acesso e acompanhe sua identidade no Bolão WDD.</p>
        </div>
      </div>

      <div className="profile-grid">
        <section className="admin-panel">
          <header>
            <div>
              <h2>Dados do participante</h2>
              <p>Como você aparece no bolão.</p>
            </div>
          </header>
          <div className="info-list">
            <span>Nome <strong>{currentUser.name}</strong></span>
            <span>Perfil <strong>{currentUser.role === 'admin' ? 'Administrador' : 'Participante'}</strong></span>
          </div>
          {currentUser.role === 'admin' ? null : <FavoriteTeamField userId={currentUser.id} />}
        </section>

        <ShowcaseCard userId={currentUser.id} />

        <InstallCard />

        <section className="admin-panel">
          <header>
            <div>
              <h2>Alterar senha</h2>
              <p>Use sua senha atual para definir uma nova senha.</p>
            </div>
          </header>
          {message ? <div className="inline-feedback">{message}</div> : null}
          {error ? <div className="error-banner">{error}</div> : null}
          <form className="admin-fields-grid admin-fields-grid--profile" onSubmit={handlePasswordChange}>
            <label className="admin-field">
              <span>Senha atual</span>
              <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
            </label>
            <label className="admin-field">
              <span>Nova senha</span>
              <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
            </label>
            <label className="admin-field">
              <span>Confirmar senha</span>
              <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
            </label>
            <div className="admin-panel__actions">
              <button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Salvar nova senha'}</button>
            </div>
          </form>
        </section>
      </div>
    </section>
  );
}

/** App no celular (Fase 8): instalar pelo Chrome/Android ou instrucoes do iPhone. */
function InstallCard() {
  const { canInstall, installed, ios, install } = useInstallPrompt();

  return (
    <section className="admin-panel install-card">
      <header>
        <div>
          <div className="title-help"><h2>App no celular</h2><HelpLink topic="app" label="app no celular" /></div>
          <p>Ícone na tela inicial, abre em tela cheia e rápido.</p>
        </div>
      </header>
      {installed ? (
        <p><i className="bi bi-check2-circle" aria-hidden="true" /> Você está usando o app instalado.</p>
      ) : canInstall ? (
        <div className="admin-panel__actions">
          <button type="button" className="primary-button" onClick={() => void install()}>
            <i className="bi bi-download" aria-hidden="true" /> Instalar app
          </button>
        </div>
      ) : ios ? (
        <ol>
          <li>Abra o Bolão WDD no <strong>Safari</strong>.</li>
          <li>Toque em <strong>Compartilhar</strong> <i className="bi bi-box-arrow-up" aria-label="(ícone de compartilhar)" />.</li>
          <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
        </ol>
      ) : (
        <p>No celular, abra o Bolão WDD no Chrome e toque em <strong>Instalar app</strong> no menu <i className="bi bi-three-dots-vertical" aria-label="(menu)" />.</p>
      )}
    </section>
  );
}

const SLOT_LABELS: Array<['avatar' | 'frame' | 'badge' | 'title' | 'skin', string]> = [
  ['avatar', 'Avatar'],
  ['frame', 'Moldura'],
  ['badge', 'Selo'],
  ['title', 'Título'],
  ['skin', 'Visual do card']
];

/** Vitrine (Fase 14): conquistas e o que o participante esta usando. */
function ShowcaseCard({ userId }: { userId: string }) {
  const { achievements, error } = useAchievements(userId);
  const cosmetics = useCosmetics(userId);
  const unlocked = achievements.filter((item) => item.unlocked).length;

  return (
    <section className="admin-panel profile-showcase" aria-label="Vitrine">
      <header>
        <div>
          <div className="title-help"><h2>Vitrine</h2><HelpLink topic="loja" label="loja e avatar" /></div>
          <p>{unlocked} de {achievements.length || 5} conquistas liberadas. Os itens em uso aparecem para todos no ranking e nos desafios.</p>
        </div>
      </header>
      <ul className="info-list profile-showcase__items">
        {SLOT_LABELS.map(([slot, label]) => {
          const item = cosmetics[slot];
          return (
            <li key={slot}>
              {label} <strong>{item ? (slot === 'title' ? `${item.name} ("${titleText(item)}")` : item.name) : 'Nenhum'}</strong>
            </li>
          );
        })}
      </ul>
      {error ? <div className="error-banner">{error}</div> : null}
      <AchievementList achievements={achievements} />
      <p className="muted-text">Para trocar os itens, use Coins → Meu inventário.</p>
    </section>
  );
}

/** Time do coracao: o escudo aparece no avatar quando nao ha item de avatar em uso. */
function FavoriteTeamField({ userId }: { userId: string }) {
  const { favoriteTeam } = useCosmetics(userId);
  const [team, setTeam] = useState(favoriteTeam || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setTeam(favoriteTeam || '');
  }, [favoriteTeam]);

  async function save(next: string) {
    setTeam(next);
    setSaving(true);
    setFeedback(null);
    try {
      const { error } = await requireSupabase().rpc('set_favorite_team', { p_team: next || null });
      if (error) throw error;
      window.dispatchEvent(new Event(COSMETICS_CHANGED_EVENT));
      setFeedback({ tone: 'ok', text: next ? `${next} é o seu time. O escudo já aparece no seu avatar.` : 'Time removido: o avatar volta para as iniciais.' });
    } catch (err) {
      // Erros do Supabase chegam como objeto com "message" (nao como Error).
      const message = err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : '';
      setFeedback({ tone: 'error', text: message ? `Não foi possível salvar o time: ${message}` : 'Não foi possível salvar o time.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="favorite-team">
      <label className="admin-field">
        <span>Time do coração</span>
        <select value={team} onChange={(event) => void save(event.target.value)} disabled={saving}>
          <option value="">Nenhum (mostrar iniciais)</option>
          {listKnownTeams().map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <small>O escudo vira o seu avatar no ranking, nos desafios e no perfil. Um avatar da loja em uso fica por cima.</small>
      </label>
      {feedback ? <div className={`banner banner--${feedback.tone}`} role="status">{feedback.text}</div> : null}
    </div>
  );
}
