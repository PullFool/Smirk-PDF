// Small inline icons (no icon font, nothing loaded from the network).
const Svg = ({ children, size = 18, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{children}</svg>
);

export const IconOpen = (p) => <Svg {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Svg>;
export const IconSidebar = (p) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></Svg>;
export const IconZoomIn = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3M11 8v6M8 11h6" /></Svg>;
export const IconZoomOut = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3M8 11h6" /></Svg>;
export const IconFitWidth = (p) => <Svg {...p}><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4" /></Svg>;
export const IconFitPage = (p) => <Svg {...p}><rect x="6" y="3" width="12" height="18" rx="1.5" /><path d="M9 8h6M9 12h6M9 16h3" /></Svg>;
export const IconSearch = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></Svg>;
export const IconPrint = (p) => <Svg {...p}><path d="M7 9V3h10v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M7 14h10v7H7z" /></Svg>;
export const IconUp = (p) => <Svg {...p}><path d="M6 15l6-6 6 6" /></Svg>;
export const IconDown = (p) => <Svg {...p}><path d="M6 9l6 6 6-6" /></Svg>;
export const IconClose = (p) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
export const IconRotateLeft = (p) => <Svg {...p}><path d="M3 4v6h6" /><path d="M3.5 13a8.5 8.5 0 1 0 2.2-6.8L3 10" /></Svg>;
export const IconRotateRight = (p) => <Svg {...p}><path d="M21 4v6h-6" /><path d="M20.5 13a8.5 8.5 0 1 1-2.2-6.8L21 10" /></Svg>;
export const IconTrash = (p) => <Svg {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>;
export const IconBlankPage = (p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M12 11v6M9 14h6" /></Svg>;
export const IconInsertPdf = (p) => <Svg {...p}><rect x="3" y="6" width="11" height="15" rx="1.5" /><path d="M8 3h11a2 2 0 0 1 2 2v11M8.5 11v6M5.5 14h6" /></Svg>;
export const IconExtract = (p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4" /><path d="M14 3v5h5v4" /><path d="M15 18h7M19 15l3 3-3 3" /></Svg>;
export const IconSave = (p) => <Svg {...p}><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M7 3v6h8V3M7 21v-7h10v7" /></Svg>;
export const IconUndo = (p) => <Svg {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Svg>;
export const IconRedo = (p) => <Svg {...p}><path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></Svg>;
export const IconFile =(p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></Svg>;
