// Ícones em SVG (sem dependências externas).
const base = { width: 30, height: 30, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const GearIcon = (p) => (
  <svg {...base} {...p} fill="currentColor" stroke="none">
    <path d="M10.3 2h3.4l.5 2.6a7.9 7.9 0 0 1 1.9.8l2.2-1.5 2.4 2.4-1.5 2.2c.4.6.6 1.2.8 1.9l2.6.5v3.4l-2.6.5a7.9 7.9 0 0 1-.8 1.9l1.5 2.2-2.4 2.4-2.2-1.5a7.9 7.9 0 0 1-1.9.8l-.5 2.6h-3.4l-.5-2.6a7.9 7.9 0 0 1-1.9-.8l-2.2 1.5-2.4-2.4 1.5-2.2a7.9 7.9 0 0 1-.8-1.9L2 13.7v-3.4l2.6-.5c.2-.7.4-1.3.8-1.9L3.9 5.7l2.4-2.4 2.2 1.5c.6-.4 1.2-.6 1.9-.8L10.3 2Zm1.7 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" />
  </svg>
);

export const HomeIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M3 11 12 3l9 8" />
    <path d="M5 10v10h5v-6h4v6h5V10" />
  </svg>
);

export const GridIcon = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
    <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
    <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
    <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
  </svg>
);

export const DownloadIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M4 17v3h16v-3" />
  </svg>
);

export const DatabaseIcon = (p) => (
  <svg {...base} {...p} strokeWidth={1.3} fill="currentColor" stroke="#2a2300">
    {/* discos desenhados de baixo para cima, para as bordas aparecerem */}
    <path d="M4 14.5v4c0 1.7 3.6 3 8 3s8-1.3 8-3v-4c0 1.7-3.6 3-8 3s-8-1.3-8-3Z" />
    <path d="M4 10v4.5c0 1.7 3.6 3 8 3s8-1.3 8-3V10c0 1.7-3.6 3-8 3s-8-1.3-8-3Z" />
    <path d="M4 5.5V10c0 1.7 3.6 3 8 3s8-1.3 8-3V5.5c0 1.7-3.6 3-8 3s-8-1.3-8-3Z" />
    <ellipse cx="12" cy="5.5" rx="8" ry="3" />
  </svg>
);

export const SearchIcon = (p) => (
  <svg {...base} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-4-4" />
  </svg>
);

export const CloseIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const PuzzleIcon = (p) => (
  <svg {...base} {...p} strokeWidth={1.4}>
    <path d="M9 4h3.5a1.8 1.8 0 1 1 3 0H19v4.5a1.8 1.8 0 1 1 0 3V16h-3.5a1.8 1.8 0 1 0-3 0H9v-3.5a1.8 1.8 0 1 0 0-3Z" />
  </svg>
);

export const ToolsIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M14.7 6.3a4 4 0 0 0 5 5L21 12.6l-1.4 1.4-1.3-1.3a4 4 0 0 1-5-5L12 6.4 13.4 5l1.3 1.3Z" />
    <path d="M13 11 4.5 19.5a1.8 1.8 0 0 1-2.5-2.5L10.5 8.5" />
  </svg>
);

export const SaveIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M4 4h12l4 4v12H4Z" />
    <path d="M8 4v5h7V4M8 20v-6h8v6" />
  </svg>
);

export const SlidersIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M4 7h8M18 7h2M4 17h2M12 17h8" />
    <circle cx="15" cy="7" r="2.6" />
    <circle cx="9" cy="17" r="2.6" />
  </svg>
);

export const StackIcon = (p) => (
  <svg {...base} {...p}>
    <path d="m12 3 9 4.500-9 4.500-9-4.500z" />
    <path d="m3 12 9 4.500 9-4.500" />
    <path d="m3 16.500 9 4.500 9-4.500" />
  </svg>
);

export const PictureIcon = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.8" />
    <path d="m4 18 5.500-5 3.500 3 3.500-4 4 4.500" />
  </svg>
);

export const GamepadIcon = (p) => (
  <svg {...base} {...p}>
    <path d="M7.5 7h9a5 5 0 0 1 4.9 4l.6 4.2a2.6 2.6 0 0 1-4.6 2L15.500 15h-7l-1.900 2.200a2.600 2.600 0 0 1-4.600-2L2.600 11a5 5 0 0 1 4.900-4Z" />
    <path d="M8 9.500v3M6.500 11h3M15.500 11h.01M17.500 11h.01" />
  </svg>
);
