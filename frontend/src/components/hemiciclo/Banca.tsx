import { memo } from 'react';
import { VOTE_COLORS } from './hemiciclo-utils';

interface BancaProps {
  cx: number;
  cy: number;
  radius?: number;
  legisladorId?: number;
  legisladorNombre?: string;
  legisladorApellido?: string;
  provinciaNombre?: string;
  bloqueNombre?: string;
  bloqueColor?: string;
  votoValor?: string;
  selected?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
}

const Banca = memo(function Banca({
  cx,
  cy,
  radius = 7,
  legisladorId,
  legisladorNombre,
  legisladorApellido,
  provinciaNombre,
  bloqueNombre,
  bloqueColor,
  votoValor,
  selected = false,
  highlighted = false,
  dimmed = false,
  onClick,
}: BancaProps) {
  // Determine fill color: vote color > block color > fallback
  let fillColor = '#d1d5db'; // gray-300 default
  if (votoValor && VOTE_COLORS[votoValor]) {
    fillColor = VOTE_COLORS[votoValor];
  } else if (bloqueColor) {
    fillColor = bloqueColor;
  }

  const tooltip = [legisladorNombre, legisladorApellido].filter(Boolean).join(' ');
  const subtitle = [provinciaNombre, bloqueNombre].filter(Boolean).join(' · ');
  const fullTooltip = [tooltip, subtitle].filter(Boolean).join('\n');

  const r = selected ? radius + 3 : highlighted ? radius + 1.5 : radius;
  const strokeColor = selected ? '#1e293b' : highlighted ? '#1e293b' : 'white';
  const strokeW = selected ? 2.5 : highlighted ? 2 : 0.8;
  const opacity = dimmed ? 0.3 : 1;

  return (
    <circle
      cx={cx}
      cy={cy}
      r={r}
      fill={fillColor}
      stroke={strokeColor}
      strokeWidth={strokeW}
      opacity={opacity}
      data-legislador-id={legisladorId}
      className="transition-all duration-300 cursor-pointer hover:opacity-80 hover:stroke-slate-600"
      onClick={onClick}
    >
      {fullTooltip && <title>{fullTooltip}</title>}
    </circle>
  );
});

export default Banca;
