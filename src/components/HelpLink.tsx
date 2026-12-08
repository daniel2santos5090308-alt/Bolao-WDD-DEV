import type { HelpTopic } from '../services/help';

/** "?" pequeno ao lado de um titulo: abre a Ajuda direto na secao certa. */
export function HelpLink({ topic, label }: { topic: HelpTopic; label: string }) {
  return (
    <a className="help-link" href={`#/ajuda/${topic}`} aria-label={`Ajuda: ${label}`} title={`Ajuda: ${label}`}>
      <i className="bi bi-question-circle" aria-hidden="true" />
    </a>
  );
}
