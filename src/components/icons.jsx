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
export const IconSaveCopy = (p) => <Svg {...p}><path d="M8 3h9l4 4v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M10 3v4h6V3" /><path d="M3 8v11a2 2 0 0 0 2 2h11" /></Svg>;
export const IconUndo = (p) => <Svg {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></Svg>;
export const IconRedo = (p) => <Svg {...p}><path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></Svg>;
export const IconFile =(p) => <Svg {...p}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></Svg>;
export const IconAnnotate = (p) => <Svg {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></Svg>;
export const IconPointer = (p) => <Svg {...p}><path d="M5 3l14 7-6 2-2 6z" /></Svg>;
export const IconText = (p) => <Svg {...p}><path d="M5 6V4h14v2M12 4v16M9 20h6" /></Svg>;
export const IconDate = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Svg>;
export const IconSign = (p) => <Svg {...p}><path d="M3 17c3-6 5-9 6-8s-3 8-1 8 4-6 5-5-1 5 1 5 3-2 4-3" /><path d="M3 21h18" /></Svg>;
export const IconHighlight = (p) => <Svg {...p}><path d="M9 14l-3 3v3h3l3-3" /><path d="M9 14l7-9 4 4-9 7z" /><path d="M14 21h7" /></Svg>;
export const IconPen = (p) => <Svg {...p}><path d="M3 19c4 0 4-6 8-6s3 5 7 5 3-9 3-9" /></Svg>;
export const IconBox = (p) => <Svg {...p}><rect x="4" y="6" width="16" height="12" rx="1" /></Svg>;
export const IconArrow = (p) => <Svg {...p}><path d="M5 19L19 5M10 5h9v9" /></Svg>;
export const IconEditText = (p) => <Svg {...p}><path d="M4 7V5h10v2M9 5v12M7 17h4" /><path d="M14 20l1-3 5-5 2 2-5 5z" /></Svg>;
export const IconImage = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 8" /></Svg>;
