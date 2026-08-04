import { createContext, useContext } from 'react';

export const SpeechesContext = createContext<{
  /** Currently hovered legislador id from a speech card. Highlight the banca. */
  hoveredLegisladorId: number | null;
  setHoveredLegisladorId: (id: number | null) => void;
}>({
  hoveredLegisladorId: null,
  setHoveredLegisladorId: () => {},
});

export const useSpeeches = () => useContext(SpeechesContext);