import { useEffect, useState, type ReactElement } from 'react';
import { AchievementList } from '../components/AchievementList';
import { parseHelpTopic } from '../app/routes';
import { useAchievements } from '../hooks/useAchievements';
import { useBolaoData } from '../hooks/useBolaoData';
import { useCoinSettings } from '../hooks/useCoinSettings';
import { KIND_HELP, KIND_LABELS, MAX_OPEN_PER_ROUND, STAKE_CAP_RATIO, type ChallengeKind } from '../services/challengeRules';
import { HELP_TOPICS, coinRewards, isHelpTopic, scoringRules, type HelpTopic } from '../services/help';
import { getScoringSettings } from '../services/scoring';

interface HelpPageProps {
  currentUser: BolaoUser;
  seasonKey: string;
  onShowWhatsNew(): void;
}

function topicFromHash(): HelpTopic | '' {
  const topic = parseHelpTopic(window.location.hash);
  return isHelpTopic(topic) ? topic : '';
}

/**
 * Ajuda: como funciona o bolao. Pontos e Coins vem das configuracoes atuais
 * (o texto acompanha qualquer ajuste do admin).
 */
export function HelpPage({ currentUser, seasonKey, onShowWhatsNew }: HelpPageProps) {
  const { data } = useBolaoData();
  const scoring = getScoringSettings(data);
  const { settings: coinSettings, loading: coinLoading } = useCoinSettings(seasonKey);
  const { achievements } = useAchievements(currentUser.id);
  const [open, setOpen] = useState<Set<HelpTopic>>(() => {
    const topic = topicFromHash();
    return new Set(topic ? [topic] : []);
  });

  // "?" de outra tela (ou outro "?" com a Ajuda aberta): abre e mostra a secao.
  useEffect(() => {
    function focusTopic() {
      const topic = topicFromHash();
      if (!topic) return;
      setOpen((current) => new Set([...current, topic]));
      window.requestAnimationFrame(() => document.getElementById(`ajuda-${topic}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    }
    focusTopic();
    window.addEventListener('hashchange', focusTopic);
    return () => window.removeEventListener('hashchange', focusTopic);
  }, []);

  function toggle(topic: HelpTopic, isOpen: boolean) {
    setOpen((current) => {
      const next = new Set(current);
      if (isOpen) next.add(topic); else next.delete(topic);
      return next;
    });
  }

  const rewards = coinRewards(coinSettings);
  const kinds = Object.keys(KIND_LABELS) as ChallengeKind[];

  const content: Record<HelpTopic, ReactElement> = {
    pontuacao: (
      <>
        <p>Em cada jogo você palpita o placar. Os pontos saem assim:</p>
        <div className="table-wrap">
          <table className="data-table help-table">
            <thead><tr><th>Situação</th><th>Exemplo</th><th className="num">Vale</th></tr></thead>
            <tbody>
              {scoringRules(scoring).map((row) => (
                <tr key={row.label}><td>{row.label}</td><td className="muted-text">{row.example}</td><td className="num strong">{row.points}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul>
          <li>Dá para palpitar e mudar o palpite até o horário de início do jogo. Depois disso, o palpite trava.</li>
          <li>Os palpites dos outros participantes aparecem no card do jogo quando o jogo começa.</li>
          <li><strong>Desempate no ranking:</strong> pontos, cravadas, na trave e jogos apostados. Persistindo o empate, a posição é dividida.</li>
        </ul>
      </>
    ),
    coins: (
      <>
        <p>WDD Coins são a moeda do bolão, para desafios e para a loja. <strong>Não valem dinheiro</strong> e não são compradas nem trocadas por prêmio.</p>
        {coinLoading ? <p className="muted-text">Carregando valores…</p> : (
          <ul className="help-values">
            {rewards.map((row) => <li key={row.label}><span>{row.label}</span><strong>{row.amount}</strong></li>)}
          </ul>
        )}
        <ul>
          <li>Os prêmios caem quando o admin processa a rodada, depois do último jogo. Empate no pódio: cada um recebe o prêmio da posição.</li>
          {coinSettings.initialBalance > 0 ? <li>Bônus de boas-vindas de {coinSettings.initialBalance.toLocaleString('pt-BR')} Coins, pago uma única vez.</li> : null}
          <li>O saldo não zera: ao começar uma temporada nova, ele vai junto.</li>
          <li>O extrato, na página Coins, mostra cada entrada e saída.</li>
        </ul>
      </>
    ),
    desafios: (
      <>
        <p>Desafie outro participante valendo Coins. Tem três tipos:</p>
        <ul>
          {kinds.map((kind) => <li key={kind}><strong>{KIND_LABELS[kind]}:</strong> {KIND_HELP[kind]}</li>)}
        </ul>
        <ul>
          <li>O valor é de no máximo {Math.round(STAKE_CAP_RATIO * 100)}% do seu saldo disponível, e fica bloqueado até o desafio terminar.</li>
          <li>Até {MAX_OPEN_PER_ROUND} desafios abertos por pessoa em cada rodada.</li>
          <li>O desafio precisa ser aceito antes do primeiro jogo da rodada. Se não for, expira e as Coins voltam.</li>
          <li>O resultado sai sozinho quando o admin processa a rodada. Não tem taxa: quem vence leva tudo.</li>
          <li>Os desafios ficam na página Jogos, em "Desafios da rodada".</li>
        </ul>
      </>
    ),
    conquistas: (
      <>
        <p>Conquistas são calculadas pelo sistema a partir dos seus palpites e desafios. Cada uma libera um item de futebol para comprar na loja.</p>
        <AchievementList achievements={achievements} emptyText="As conquistas aparecem aqui." />
      </>
    ),
    loja: (
      <>
        <ul>
          <li><strong>Loja:</strong> na página Coins. Itens comprados são seus para sempre, e ninguém compra o mesmo item duas vezes.</li>
          <li><strong>Itens bloqueados</strong> são liberados por uma conquista; o item mostra qual é e quanto falta.</li>
          <li><strong>Equipar:</strong> moldura no avatar, selo ao lado do nome, título embaixo e avatar. Um item por espaço; troque quando quiser.</li>
          <li><strong>Time do coração:</strong> em Perfil, grátis. O escudo vira seu avatar enquanto você não usar um avatar da loja.</li>
          <li>O seu visual aparece no ranking, nos desafios, nos destaques e nos palpites da galera.</li>
        </ul>
      </>
    ),
    tabela: (
      <>
        <ul>
          <li><strong>Tabela:</strong> a classificação do Brasileirão, atualizada a cada resultado lançado. Desempate: pontos, vitórias, saldo de gols, gols pró e confronto direto.</li>
          <li><strong>Galeria de campeões:</strong> no fim do Ranking, com o pódio de cada temporada encerrada.</li>
          <li><strong>Destaques:</strong> maior cravador, mais acertos em bônus, melhor aproveitamento e quem mais subiu.</li>
        </ul>
      </>
    ),
    app: (
      <>
        <ul>
          <li><strong>Android (Chrome):</strong> em Perfil → App no celular, toque em Instalar. Ou no menu ⋮ → Instalar app.</li>
          <li><strong>iPhone (Safari):</strong> toque em Compartilhar → Adicionar à Tela de Início.</li>
          <li>Quando sair uma versão nova, aparece o aviso "Nova versão disponível". Toque em Atualizar o app.</li>
          <li>Esqueceu a senha? Fale com o admin do bolão, que redefine para você.</li>
        </ul>
      </>
    )
  };

  return (
    <section className="page-stack help-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Ajuda</span>
          <h1>Como funciona o bolão</h1>
          <p>Toque em um assunto para abrir.</p>
        </div>
        <div className="page-header__actions">
          <button type="button" className="ghost-button" onClick={onShowWhatsNew}>
            <i className="bi bi-stars" aria-hidden="true" /> Ver novidades
          </button>
        </div>
      </header>

      <div className="help-list">
        {HELP_TOPICS.map((topic) => (
          <details
            key={topic.id}
            id={`ajuda-${topic.id}`}
            className="panel help-section"
            open={open.has(topic.id)}
            onToggle={(event) => toggle(topic.id, (event.currentTarget as HTMLDetailsElement).open)}
          >
            <summary>
              <i className={`bi ${topic.icon}`} aria-hidden="true" />
              <span>{topic.title}</span>
              <i className="bi bi-chevron-down help-section__chevron" aria-hidden="true" />
            </summary>
            <div className="help-section__body">{content[topic.id]}</div>
          </details>
        ))}
      </div>
    </section>
  );
}
