// Icons. The first group is copied from WebABP; the rest is drawn in the same style. The names say from which page they are copied.

const ICONS = {
  'visualisation': `<path d="M2.5 12 C 5 7.5 8.5 5.5 12 5.5 C 15.5 5.5 19 7.5 21.5 12 C 19 16.5 15.5 18.5 12 18.5 C 8.5 18.5 5 16.5 2.5 12 Z"/><circle cx="12" cy="12" r="2.8"/><circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none"/>`,
  'analysis': `<polyline points="3 4 3 21 21 21"/><polyline points="5.5 16 9.5 11 13.5 13.5 19 6.5"/><circle cx="5.5" cy="16" r="1.2" fill="currentColor" stroke="none"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor" stroke="none"/><circle cx="13.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="19" cy="6.5" r="1.2" fill="currentColor" stroke="none"/>`,
  'parameters': `<line x1="3" y1="6" x2="21" y2="6"/><circle cx="9" cy="6" r="2"/><line x1="3" y1="12" x2="21" y2="12"/><circle cx="16" cy="12" r="2"/><line x1="3" y1="18" x2="21" y2="18"/><circle cx="7" cy="18" r="2"/>`,
  'export': `<polyline points="3 14 3 20 21 20 21 14"/><line x1="12" y1="3" x2="12" y2="14"/><polyline points="7.5 9.5 12 14 16.5 9.5"/>`,
  'notes': `<path d="M6 3 H 15 L 19 7 V 21 H 6 Z"/><polyline points="15 3 15 7 19 7"/><line x1="9" y1="12" x2="14" y2="12"/><line x1="9" y1="15.5" x2="13" y2="15.5"/><path d="M9.4 18.8 C 9.4 17 10.4 16.4 11.4 16.4 C 12.4 16.4 13.4 17 13.4 18.8 L 13.4 19 L 14.4 19 M 9.4 19 L 8.4 19"/>`,
  'credits': `<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16.5"/><circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none"/>`,
  'run': `<polygon points="7 4 20 12 7 20"/>`,
  'pause': `<rect x="6.5" y="4.5" width="3.5" height="15" rx="0.5"/><rect x="14" y="4.5" width="3.5" height="15" rx="0.5"/>`,
  'reset': `<path d="M20 12 A 8 8 0 1 1 6.5 6.4"/><polyline points="4 3 6.5 6.4 10 5.5"/>`,
  'snapshot': `<path d="M3 7 H 7.5 L 9 4.5 H 15 L 16.5 7 H 21 V 19 H 3 Z"/><circle cx="12" cy="13" r="3.5"/><line x1="12" y1="10" x2="12" y2="15.5"/><polyline points="10 13.5 12 15.5 14 13.5"/>`,
  'theme-dark': `<path d="M20.5 14.5 A 8.5 8.5 0 1 1 9.5 3.5 A 7 7 0 0 0 20.5 14.5 Z"/>`,
  'theme-light': `<circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4.5"/><line x1="12" y1="19.5" x2="12" y2="22"/><line x1="2" y1="12" x2="4.5" y2="12"/><line x1="19.5" y1="12" x2="22" y2="12"/><line x1="4.93" y1="4.93" x2="6.7" y2="6.7"/><line x1="17.3" y1="17.3" x2="19.07" y2="19.07"/><line x1="4.93" y1="19.07" x2="6.7" y2="17.3"/><line x1="17.3" y1="6.7" x2="19.07" y2="4.93"/>`,
  'collapse': `<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="9" y1="4" x2="9" y2="20"/><polyline points="16 9 13 12 16 15"/>`,
  'expand': `<rect x="3" y="4" width="18" height="16" rx="1.5"/><line x1="9" y1="4" x2="9" y2="20"/><polyline points="13 9 16 12 13 15"/>`,

  // WebVM and WebSAMoS
  'look': `<path d="M6 3.5 L18.5 12.5 L12.6 13.6 L15.8 19.8 L13 21.2 L9.9 15 L6 19 Z"/>`,
  'step': `<polygon points="5 4 15 12 5 20"/><line x1="19" y1="4.5" x2="19" y2="19.5"/>`,
  'recenter': `<polyline points="3 8 3 3 8 3"/><polyline points="16 3 21 3 21 8"/><polyline points="21 16 21 21 16 21"/><polyline points="8 21 3 21 3 16"/><circle cx="12" cy="12" r="2"/>`,

  // WebDefects
  'move': `<circle cx="7" cy="16.5" r="3.4" fill="currentColor"/><path d="M10.5 13 L18.5 5"/><polyline points="13 4.6 19 4.6 19 10.6"/>`,

  // Drawn for this page
  'system': `<circle cx="8" cy="12" r="4.6"/><path d="M8 9.8 V14.2 M5.8 12 H10.2"/><circle cx="18" cy="6.5" r="2.4"/><circle cx="18.6" cy="17" r="2.4"/>`,
  'pick': `<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="8.2" stroke-dasharray="3.4 2.8"/>`,
  'draw': `<path d="M4 20 L5.2 15.4 L16 4.6 L19.4 8 L8.6 18.8 Z"/><path d="M13.6 7 L17 10.4"/>`,
  'charge': `<circle cx="12" cy="12" r="8.4"/><path d="M12 7.2 V12.4 M9.4 9.8 H14.6 M9.4 16 H14.6"/>`,
  'erase': `<path d="M8.6 19.5 L3.8 14.7 L13.6 4.9 L20 11.3 L11.8 19.5 Z"/><path d="M8.8 9.7 L15.2 16.1"/><path d="M8.6 19.5 H20.5"/>`,
};

export function icon(name, size = 20) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
