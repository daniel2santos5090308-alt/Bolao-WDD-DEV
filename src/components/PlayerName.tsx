import { useState, type CSSProperties } from 'react';
import { useCosmetics } from '../app/CosmeticsContext';
import { avatarIcon, colorOf, initialsOf, isImageValue, titleText } from '../services/cosmetics';
import { getTeamLogoUrl } from '../services/teams';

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
 * Participante com o visual equipado: avatar (item da loja > escudo do time do
 * coracao > iniciais), moldura em volta, selo ao lado do nome e titulo embaixo.
 */
export function PlayerName({ userId, name, label, size = 'sm', showAvatar = true, showTitle = true }: PlayerNameProps) {
  const { avatar, favoriteTeam, frame, badge, title } = useCosmetics(userId);
  const [failedLogo, setFailedLogo] = useState('');
  const teamLogo = favoriteTeam ? getTeamLogoUrl(favoriteTeam) : null;
  const showTeam = !avatar && teamLogo && failedLogo !== teamLogo;
  const avatarColor = colorOf(avatar);
  const frameColor = colorOf(frame);
  const badgeColor = colorOf(badge);
  const badgeImage = badge && isImageValue(badge.previewValue) ? badge.previewValue : '';
  const avatarStyle = frameColor ? ({ '--frame-color': frameColor } as CSSProperties) : undefined;
  const badgeStyle = badgeColor ? ({ '--badge-color': badgeColor } as CSSProperties) : undefined;
  const titleLabel = showTitle ? titleText(title) : '';

  return (
    <span className={`player player--${size}`}>
      {showAvatar ? (
        <span
          className={`player-avatar${frame ? ' has-frame' : ''}${avatar ? ' has-avatar' : ''}${showTeam ? ' has-team' : ''}`}
          style={{ ...avatarStyle, ...(avatarColor ? { '--avatar-color': avatarColor } : {}) } as CSSProperties}
          title={[avatar ? `Avatar: ${avatar.name}` : showTeam ? `Time do coração: ${favoriteTeam}` : '', frame ? `Moldura: ${frame.name}` : ''].filter(Boolean).join(' · ') || undefined}
          aria-hidden="true"
        >
          {avatar ? (
            isImageValue(avatar.previewValue) ? <img src={avatar.previewValue} alt="" /> : <i className={`bi ${avatarIcon(avatar)}`} />
          ) : showTeam && teamLogo ? (
            <img src={teamLogo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedLogo(teamLogo)} />
          ) : (
            initialsOf(name)
          )}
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
