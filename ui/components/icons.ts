// Small line icons, drawn here so the page needs no image files.

const ICONS: Record<string, string> = {
  terminal: `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>`,
  book: `<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4M8 7h7M8 11h5"/>`,
  check: `<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>`,
  pencil: `<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>`,
  bolt: `<path d="M13 2 5 13h6l-1 9 8-11h-6z"/>`,
  flag: `<path d="M5 22V3M5 4h11l-2 4 2 4H5"/>`,
  gauge: `<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-6"/><circle cx="12" cy="17" r="1.2"/>`,
  lock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  bulb: `<path d="M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.8.8-1 1.5-1 2.5H9c0-1-.2-1.7-1-2.5z"/>`,
  note: `<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h5"/>`,
  wrench: `<path d="M14.5 6a4 4 0 0 0 5 5L11 19.5a2.5 2.5 0 0 1-3.5-3.5L16 7.5"/><path d="M14.5 6 18 2.5"/>`,
  target: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>`,
  share: `<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.9 7.6-3.8M8.2 13.1l7.6 3.8"/>`,
  shield: `<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2.5 2.5L15 10"/>`,
  hand: `<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7s-5-2-6.5-5L3 13.5c-.5-1 .8-2.2 2-1.3z"/>`,
  solo: `<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>`,
  feather: `<path d="M20 4c-7 0-13 4-14 12l-2 4"/><path d="M6 16c6 1 11-2 12-7M20 4c0 2-.5 3.5-2 5h-5"/>`,
  leaf: `<path d="m12 3 2.2 6.2L20.5 12l-6.3 2.2L12 21l-2.2-6.8L3.5 12l6.3-2.8z"/>`,
  flask: `<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 14h9"/>`,
  gear: `<path d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/><circle cx="12" cy="12" r="3.2"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  cards: `<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 7V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-3"/>`,
};
export const icon = (name: string) => `<svg class="gi" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
