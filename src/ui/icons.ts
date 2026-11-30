/** One line-icon family: 16-unit grid drawn at 18px, 1.5 stroke, in the current text colour. */
export const icon = (d: string, size = 18) =>
  `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICON = {
  arrowRight: icon(`<path d="M3 8h10M9 4l4 4-4 4"/>`),
  arrowLeft: icon(`<path d="M13 8H3M7 4L3 8l4 4"/>`, 16),
  chevronDown: icon(`<path d="M4 6l4 4 4-4"/>`, 16),
  check: icon(`<path d="M3 8.5l3 3 7-7"/>`, 16),
  cross: icon(`<path d="M4 4l8 8M12 4l-8 8"/>`, 16),
  sliders: icon(`<path d="M2 4h7.5M12.5 4H14M2 8h2.5M7.5 8H14M2 12h8.5M13.5 12H14"/><circle cx="11" cy="4" r="1.5"/><circle cx="6" cy="8" r="1.5"/><circle cx="12" cy="12" r="1.5"/>`, 16),
};
