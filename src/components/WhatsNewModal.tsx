import { useEffect, useState } from 'react';
import type { WhatsNewRelease } from '../services/help';

interface WhatsNewModalProps {
  release: WhatsNewRelease;
  onClose(): void;
  onOpenHelp(): void;
}

/** Novidades da versao, em telas curtas. Fechar (ou Esc) conta como visto. */
export function WhatsNewModal({ release, onClose, onOpenHelp }: WhatsNewModalProps) {
  const [index, setIndex] = useState(0);
  const slide = release.slides[index];
  const isLast = index === release.slides.length - 1;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  if (!slide) return null;

  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-labelledby="whats-new-title">
      <div className="whats-new">
        <button type="button" className="whats-new__close ghost-button" onClick={onClose} aria-label="Fechar novidades">
          <i className="bi bi-x-lg" aria-hidden="true" />
        </button>
        <span className="whats-new__icon" aria-hidden="true"><i className={`bi ${slide.icon}`} /></span>
        <h2 id="whats-new-title">{slide.title}</h2>
        <p>{slide.text}</p>
        <div className="whats-new__dots" aria-label={`Novidade ${index + 1} de ${release.slides.length}`}>
          {release.slides.map((item, dot) => (
            <span key={item.title} className={dot === index ? 'is-active' : ''} aria-hidden="true" />
          ))}
        </div>
        <div className="whats-new__actions">
          {index > 0 ? <button type="button" className="ghost-button" onClick={() => setIndex(index - 1)}>Voltar</button> : <span />}
          {isLast ? (
            <span className="whats-new__end">
              <button type="button" className="ghost-button" onClick={onOpenHelp}>Abrir a Ajuda</button>
              <button type="button" className="primary-button" onClick={onClose} autoFocus>Entendi</button>
            </span>
          ) : (
            <button type="button" className="primary-button" onClick={() => setIndex(index + 1)} autoFocus>Próximo</button>
          )}
        </div>
      </div>
    </div>
  );
}
