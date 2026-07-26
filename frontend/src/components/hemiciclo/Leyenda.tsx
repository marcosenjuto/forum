interface LeyendaProps {
  bloques: Array<{ id: number; nombre: string; color: string; _count: { legisladores: number } }>;
  showVotos?: boolean;
  hoveredBloqueId?: number | null;
  selectedBloqueId?: number | null;
  onHoverBloque?: (id: number | null) => void;
  onClickBloque?: (id: number) => void;
}

export default function Leyenda({
  bloques,
  showVotos = false,
  hoveredBloqueId,
  selectedBloqueId,
  onHoverBloque,
  onClickBloque,
}: LeyendaProps) {
  const totalBancas = bloques.reduce((sum, b) => sum + b._count.legisladores, 0);

  if (showVotos) {
    const votosLegend = [
      { label: 'Afirmativo', color: '#22c55e' },
      { label: 'Negativo', color: '#ef4444' },
      { label: 'Abstención', color: '#eab308' },
      { label: 'Ausente', color: '#9ca3af' },
      { label: 'Presidente', color: '#3b82f6' },
    ];

    return (
      <div className="flex flex-wrap gap-4 justify-center mt-4">
        {votosLegend.map((item) => (
          <div key={item.label} className="flex items-center gap-1.5 text-sm text-gray-600">
            <span
              className="w-3.5 h-3.5 rounded-full inline-block"
              style={{ backgroundColor: item.color }}
            />
            {item.label}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="mt-4">
      <p className="text-sm text-gray-500 text-center mb-2">
        Total: <strong>{totalBancas}</strong> bancas · Quórum: <strong>129</strong>
      </p>
      <div className="flex flex-wrap gap-3 justify-center">
        {bloques.map((b) => {
          const isHovered = hoveredBloqueId === b.id;
          const isSelected = selectedBloqueId === b.id;
          const isDimmed = hoveredBloqueId != null && hoveredBloqueId !== b.id;

          return (
            <div
              key={b.id}
              className={`flex items-center gap-1.5 text-sm rounded-md px-2 py-1 cursor-pointer transition-all duration-200
                ${isSelected ? 'bg-blue-100 ring-2 ring-blue-400' : ''}
                ${isHovered ? 'bg-gray-100 scale-105' : ''}
                ${isDimmed ? 'opacity-40' : 'text-gray-600'}
              `}
              onMouseEnter={() => onHoverBloque?.(b.id)}
              onMouseLeave={() => onHoverBloque?.(null)}
              onClick={() => onClickBloque?.(b.id)}
            >
              <span
                className="w-3.5 h-3.5 rounded-full inline-block"
                style={{ backgroundColor: b.color }}
              />
              {b.nombre} <span className="text-gray-400">({b._count.legisladores})</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
