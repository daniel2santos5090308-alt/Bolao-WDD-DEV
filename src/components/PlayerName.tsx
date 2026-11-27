import type { CSSProperties } from 'react';
import { useCosmetics } from '../app/CosmeticsContext';
import { colorOf, initialsOf, isImageValue, titleText } from '../services/cosmetics';

interface PlayerNameProps {
  userId: string;
  name: string;
  /** Texto no lugar do nome (ex.: "Você"); o avatar continua com as iniciais do nome. */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  showAvatar?: boolean;
  showTitle?: boolean;
}

/**
 * Participante com o visual equipado (Fase 13): moldura no avatar, selo ao
 * lado do nome e titulo embaixo. Sem itens, mostra so iniciais e nome.
 */
export function PlayerName({ userId, name, label, size = 'sm', showAvatar = true, showTitle = true }: PlayerNameProps) {
  const { frame, badge, title } = useCosmetics(userId);
  const frameColor = colorOf(frame);
  const badgeColor = colorOf(badge);
  const badgeImage = badge && isImageValue(badge.previewValue) ? badge.previewValue : '';
  const avatarStyle = frameColor ? ({ '--frame-color': frameColor } as CSSProperties) : undefined;
  const badgeStyle = badgeColor ? ({ '--badge-color': badgeColor } as CSSProperties) : undefined;
  const titleLabel = showTitle ? titleText(title) : '';

  return (
    <span className={`player player--${size}`}>
      {showAvatar ? (
        <span className={`player-avatar${frame ? ' has-frame' : ''}`} style={avatarStyle} title={frame ? `Moldura: ${frame.name}` : undefined} aria-hidden="true">
          {initialsOf(name)}
        </span>
      ) : null}
      <span className="player__text">
        <span className="player__name">
          {label || name}
          {badge ? (
            <span className="player-badge" style={badgeStyle} title={`Selo: ${badge.name}`}>
              {badgeImage ? <img src={badgeImage} alt="" /> : <i className="bi bi-patch-check-fill" aria-hidden="true" />}
              <span className="sr-only">Selo: {badge.name}</span>
            </span>
          ) : null}
        </span>
        {titleLabel ? <span className="player__title">{titleLabel}</span> : null}
      </span>
    </span>
  );
}
