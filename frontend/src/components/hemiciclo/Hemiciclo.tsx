import { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import Banca from './Banca';
import BancaPopover from './BancaPopover';
import BloqueDetailPanel from './BloqueDetailPanel';
import Leyenda from './Leyenda';
import LeySelector from './LeySelector';
import SpeechesSection from './SpeechesSection';
import { SpeechesContext } from '../../contexts/SpeechesContext';
import { calculateHemicicloPositions, sortPositionsForPieSlices } from './hemiciclo-utils';

interface VotoData {
  leyId: number;
  valor: string;
  legisladorId: number;
}

export default function Hemiciclo() {
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedLeyId, setSelectedLeyId] = useState<number | null>(null);
  const [selectedBancaId, setSelectedBancaId] = useState<number | null>(null);
  const [hoveredLegislador, setHoveredLegislador] = useState<{
    id: number;
    svgX: number;
    svgY: number;
  } | null>(null);
  const [hoveredBloqueId, setHoveredBloqueId] = useState<number | null>(null);
  const [selectedBloqueId, setSelectedBloqueId] = useState<number | null>(null);
  const [speechHoveredId, setSpeechHoveredId] = useState<number | null>(null);
  const svgContainerRef = useRef<HTMLDivElement>(null);

  const speechesContextValue = useMemo(
    () => ({ hoveredLegisladorId: speechHoveredId, setHoveredLegisladorId: setSpeechHoveredId }),
    [speechHoveredId]
  );

  // Event delegation for hover on SVG circles
  useEffect(() => {
    const container = svgContainerRef.current;
    if (!container) return;
    const svg = container.querySelector('svg');
    if (!svg) return;

    let leaveTimer: ReturnType<typeof setTimeout> | null = null;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.tagName !== 'circle') return;
      const id = target.getAttribute('data-legislador-id');
      if (!id) return;

      // Cancel any pending leave — we're entering a new circle
      if (leaveTimer) {
        clearTimeout(leaveTimer);
        leaveTimer = null;
      }

      const cx = parseFloat(target.getAttribute('cx') || '0');
      const cy = parseFloat(target.getAttribute('cy') || '0');
      setHoveredLegislador({ id: Number(id), svgX: cx, svgY: cy });
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.tagName !== 'circle') return;

      // Check if we're moving to another circle or the popover
      const related = e.relatedTarget as Element | null;
      if (related) {
        const isCircle = related.tagName === 'circle' && related.getAttribute('data-legislador-id');
        const isPopover = related.closest?.('[data-popover]');
        if (isCircle || isPopover) return; // Don't close — just moving between circles or into popover
      }

      // Debounce: wait 150ms before closing, in case we re-enter quickly
      leaveTimer = setTimeout(() => {
        setHoveredLegislador(null);
        leaveTimer = null;
      }, 150);
    };

    svg.addEventListener('mouseover', handleMouseOver);
    svg.addEventListener('mouseout', handleMouseOut);
    return () => {
      svg.removeEventListener('mouseover', handleMouseOver);
      svg.removeEventListener('mouseout', handleMouseOut);
      if (leaveTimer) clearTimeout(leaveTimer);
    };
  }, []);

  const handleBancaLeave = useCallback(() => {
    setHoveredLegislador(null);
  }, []);

  // Fetch bloques — filtered by year if selected
  const { data: bloquesData } = useQuery({
    queryKey: ['bloques', selectedYear],
    queryFn: () =>
      api
        .get('/bloques', {
          params: { camara: 'DIPUTADOS', ...(selectedYear ? { anio: selectedYear } : {}) },
        })
        .then((r) => r.data),
  });

  // Fetch legisladores — filtered by year if selected
  const { data: legisladoresData } = useQuery({
    queryKey: ['legisladores', 'all', selectedYear],
    queryFn: () =>
      api
        .get('/legisladores', {
          params: { limit: 300, ...(selectedYear ? { anio: selectedYear } : {}) },
        })
        .then((r) => r.data),
  });

  // Fetch votes for selected law
  const { data: votosData } = useQuery({
    queryKey: ['leyes', selectedLeyId, 'votos'],
    queryFn: () =>
      api.get(`/leyes/${selectedLeyId}/votos`, { params: { limit: 300 } }).then((r) => r.data),
    enabled: !!selectedLeyId,
  });

  const bloques = bloquesData?.data || [];
  const legisladores = legisladoresData?.data || [];
  const votos = votosData?.data || [];

  // Build vote map: "APELLIDO NOMBRE" -> valor (name-based for historical matching)
  const votoMap = useMemo(() => {
    const map = new Map<string, string>();
    votos.forEach((v: any) => {
      const leg = v.legislador;
      if (leg) {
        const key = `${leg.apellido} ${leg.nombre}`.toUpperCase().trim();
        map.set(key, v.valor);
      }
    });
    return map;
  }, [votos]);

  // Calculate positions sorted for pie-slice grouping (by angle, not by row)
  const positions = useMemo(() => {
    const raw = calculateHemicicloPositions(900, 520, 30);
    return sortPositionsForPieSlices(raw, 450, 480);
  }, []);

  // Match legisladores to positions grouped by bloque
  const bancas = useMemo(() => {
    // Group legislators by bloqueId
    const byBloque = new Map<number, any[]>();
    const sinBloque: any[] = [];

    for (const leg of legisladores) {
      const bid = leg.bloque?.id;
      if (bid) {
        if (!byBloque.has(bid)) byBloque.set(bid, []);
        byBloque.get(bid)!.push(leg);
      } else {
        sinBloque.push(leg);
      }
    }

    // Sort bloques by size (largest first) for visual grouping
    const sortedBloques = [...byBloque.entries()].sort((a, b) => b[1].length - a[1].length);

    // Flatten: legislators grouped by bloque, then unaffiliated
    const groupedLegisladores: any[] = [];
    for (const [, legs] of sortedBloques) {
      groupedLegisladores.push(...legs);
    }
    groupedLegisladores.push(...sinBloque);

    return positions.map((pos, i) => {
      const legislador = groupedLegisladores[i] || null;
      const nameKey = legislador
        ? `${legislador.apellido} ${legislador.nombre}`.toUpperCase().trim()
        : '';
      return {
        ...pos,
        legislador,
        voto: legislador ? votoMap.get(nameKey) : undefined,
      };
    });
  }, [positions, legisladores, votoMap]);

  const selectedLegislador = selectedBancaId !== null
    ? legisladores.find((l: any) => l.id === selectedBancaId)
    : null;

  // Build legisladorId -> bloqueId map for highlighting
  const legisladorBloqueMap = useMemo(() => {
    const map = new Map<number, number>();
    legisladores.forEach((l: any) => {
      if (l.bloque?.id) map.set(l.id, l.bloque.id);
    });
    return map;
  }, [legisladores]);

  const handleHoverBloque = useCallback((id: number | null) => {
    setHoveredBloqueId(id);
  }, []);

  const handleClickBloque = useCallback((id: number) => {
    setSelectedBloqueId((prev) => (prev === id ? null : id));
    setSelectedBancaId(null); // clear legislator selection
  }, []);

  return (
    <SpeechesContext.Provider value={speechesContextValue}>
      <div>
        <LeySelector
        selectedLeyId={selectedLeyId}
        onSelectLey={setSelectedLeyId}
        selectedYear={selectedYear}
        onSelectYear={(year) => {
          setSelectedYear(year);
          setSelectedBloqueId(null);
          setSelectedBancaId(null);
        }}
      />

      <div
        ref={svgContainerRef}
        className="bg-white rounded-lg border border-gray-200 p-2 overflow-x-auto"
      >
        <svg viewBox="0 0 900 520" className="w-full max-w-3xl mx-auto" role="img" aria-label="Hemiciclo de la Cámara de Diputados">
          {/* Quorum line */}
          <line
            x1={30}
            y1={480}
            x2={870}
            y2={480}
            stroke="#e5e7eb"
            strokeWidth={1}
            strokeDasharray="6 4"
          />
          <text x={450} y={498} textAnchor="middle" className="text-xs fill-gray-400">
            Quórum: 129
          </text>

          {bancas.map((banca) => {
            const legBloqueId = banca.legislador ? legisladorBloqueMap.get(banca.legislador.id) : undefined;
            const isHighlighted = hoveredBloqueId != null && legBloqueId === hoveredBloqueId;
            const isDimmed = hoveredBloqueId != null && legBloqueId !== hoveredBloqueId;

            return (
              <Banca
                key={banca.id}
                cx={banca.x}
                cy={banca.y}
                radius={banca.row === 0 ? 5 : 6.5}
                legisladorId={banca.legislador?.id}
                legisladorNombre={banca.legislador?.nombre}
                legisladorApellido={banca.legislador?.apellido}
                provinciaNombre={banca.legislador?.provincia?.nombre}
                bloqueNombre={banca.legislador?.bloque?.nombre}
                bloqueColor={banca.legislador?.bloque?.color}
                votoValor={banca.voto}
                selected={banca.legislador?.id === selectedBancaId}
                highlighted={isHighlighted}
                dimmed={isDimmed}
                speechHighlighted={speechHoveredId === banca.legislador?.id}
                onClick={() => setSelectedBancaId(
                  banca.legislador?.id === selectedBancaId ? null : (banca.legislador?.id || null)
                )}
              />
            );
          })}
        </svg>
      </div>

      {/* Hover popover — rendered OUTSIDE the SVG container at viewport level */}
      {hoveredLegislador && svgContainerRef.current && (
        <BancaPopover
          legisladorId={hoveredLegislador.id}
          svgX={hoveredLegislador.svgX}
          svgY={hoveredLegislador.svgY}
          containerEl={svgContainerRef.current}
          onClose={handleBancaLeave}
        />
      )}

      <Leyenda
        bloques={bloques}
        showVotos={!!selectedLeyId}
        hoveredBloqueId={hoveredBloqueId}
        selectedBloqueId={selectedBloqueId}
        onHoverBloque={handleHoverBloque}
        onClickBloque={handleClickBloque}
      />

      {/* Bloque detail panel */}
      {selectedBloqueId && (
        <BloqueDetailPanel
          bloqueId={selectedBloqueId}
          onClose={() => setSelectedBloqueId(null)}
        />
      )}

      {/* Selected legislator info */}
      {selectedLegislador && (
        <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-200">
          <p className="text-sm">
            <strong>{selectedLegislador.nombre} {selectedLegislador.apellido}</strong>
            {' · '}
            {selectedLegislador.bloque?.nombre}
            {' · '}
            {selectedLegislador.provincia?.nombre}
          </p>
        </div>
      )}

      <p className="text-xs text-gray-400 text-center mt-4">
        * Las ubicaciones son a modo ilustrativo
      </p>

      {/* Speeches section — only show when a ley is selected */}
      {selectedLeyId && (
        <div className="mt-6 pt-6 border-t border-gray-200">
          <SpeechesSection leyId={selectedLeyId} />
        </div>
      )}
      </div>
    </SpeechesContext.Provider>
  );
}
