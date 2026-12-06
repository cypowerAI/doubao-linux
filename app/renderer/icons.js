'use strict';

/* 内联图标：统一 24×24 视框、1.6 描边、currentColor，无外部资源依赖。 */
const ICON_PATHS = {
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.6 19.4c.5-3 2.7-4.8 5.4-4.8s4.9 1.8 5.4 4.8"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.8c2.3.2 3.9 1.8 4.3 4.2"/>',
  puzzle: '<path d="M10 4.2c0-1 .8-1.7 1.8-1.7s1.8.7 1.8 1.7v1.5h2.6c.8 0 1.4.6 1.4 1.4v2.4h1.5c1 0 1.7.8 1.7 1.8s-.7 1.8-1.7 1.8h-1.5v2.6c0 .8-.6 1.4-1.4 1.4h-2.6v1.5c0 1-.8 1.7-1.8 1.7s-1.8-.7-1.8-1.7v-1.5H7.4c-.8 0-1.4-.6-1.4-1.4v-2.6H4.5c-1 0-1.7-.8-1.7-1.8s.7-1.8 1.7-1.8h1.5V7.1c0-.8.6-1.4 1.4-1.4H10z"/>',
  folder: '<path d="M3.5 7.4c0-1 .8-1.9 1.9-1.9h3.4l1.7 2h8c1 0 1.9.8 1.9 1.9v8.2c0 1-.8 1.9-1.9 1.9H5.4c-1 0-1.9-.8-1.9-1.9z"/>',
  settings: '<circle cx="12" cy="12" r="2.8"/><path d="M12 3.4v2M12 18.6v2M20.6 12h-2M5.4 12h-2M18.1 5.9l-1.4 1.4M7.3 16.7l-1.4 1.4M18.1 18.1l-1.4-1.4M7.3 7.3L5.9 5.9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="6.2"/><path d="M15.6 15.6L20 20"/>',
  upload: '<path d="M12 16V4.8M7.6 9.2L12 4.8l4.4 4.4"/><path d="M4.5 15.5v2.6c0 1 .8 1.9 1.9 1.9h11.2c1 0 1.9-.8 1.9-1.9v-2.6"/>',
  paperclip: '<path d="M19 11.4l-7.1 7.1a4.6 4.6 0 0 1-6.5-6.5l7.6-7.6a3.1 3.1 0 0 1 4.4 4.4l-7.6 7.6a1.6 1.6 0 0 1-2.2-2.2l6.9-6.9"/>',
  at: '<circle cx="12" cy="12" r="3.6"/><path d="M15.6 8.4v4.3c0 1.9 1 3.2 2.7 3.2 1.9 0 2.9-1.8 2.9-4.2A9.2 9.2 0 1 0 16 20.3"/>',
  slash: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="M14.2 7.6l-4.4 8.8"/>',
  send: '<path d="M12 19.2V5.2M6.4 10.8L12 5.2l5.6 5.6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>',
  more: '<circle cx="5.5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18.5" cy="12" r="1.3"/>',
  chevron: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  check: '<path d="M5 12.8l4.4 4.2L19 6.6"/>',
  clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.9"/>',
  play: '<path d="M8.4 5.8l9.4 6.2-9.4 6.2z"/>',
  pause: '<path d="M9 5.8v12.4M15 5.8v12.4"/>',
  sparkle: '<path d="M12 3.6l1.7 4.9 4.9 1.7-4.9 1.7L12 16.8l-1.7-4.9-4.9-1.7 4.9-1.7z"/><path d="M18.4 16.2l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
  fileText: '<path d="M6.4 3.8h7.2l4 4v12.4H6.4z"/><path d="M13.4 3.8v4.2h4.2M9.2 12.4h5.6M9.2 15.8h5.6"/>',
  fileSheet: '<rect x="4.6" y="4.4" width="14.8" height="15.2" rx="2.2"/><path d="M4.6 9.4h14.8M9.6 9.4v10.2M14.4 9.4v10.2"/>',
  fileImage: '<rect x="4.2" y="5" width="15.6" height="14" rx="2.4"/><circle cx="9" cy="10" r="1.6"/><path d="M5.4 17l4.4-4.2 3.2 3 2.6-2.4L19 17"/>',
  filePdf: '<path d="M6.4 3.8h7.2l4 4v12.4H6.4z"/><path d="M9.4 16.6v-4.4h1.6a1.4 1.4 0 0 1 0 2.8H9.4"/>',
  fileVideo: '<rect x="3.8" y="5.4" width="16.4" height="13.2" rx="2.6"/><path d="M10.4 9.6l4.6 2.4-4.6 2.4z"/>',
  filePpt: '<path d="M6.4 3.8h7.2l4 4v12.4H6.4z"/><path d="M9.4 16.6v-4.4h2a1.4 1.4 0 0 1 0 2.8h-2"/>',
  link: '<path d="M10.4 13.6a3.6 3.6 0 0 0 5.1 0l2.6-2.6a3.6 3.6 0 0 0-5.1-5.1l-1.3 1.3"/><path d="M13.6 10.4a3.6 3.6 0 0 0-5.1 0l-2.6 2.6a3.6 3.6 0 0 0 5.1 5.1l1.3-1.3"/>',
  plug: '<path d="M9 3.8v4.4M15 3.8v4.4"/><path d="M6.4 8.2h11.2v3.4a5.6 5.6 0 0 1-11.2 0z"/><path d="M12 17.2v3"/>',
  bot: '<rect x="4.4" y="7.4" width="15.2" height="11.4" rx="3.4"/><path d="M12 4.2v3.2M9 12.4v1.6M15 12.4v1.6"/>',
  trash: '<path d="M5 7.4h14M9.4 7.4V5.2h5.2v2.2M7 7.4l.8 12h8.4l.8-12"/>',
  download: '<path d="M12 4.8v11M7.6 11.4L12 15.8l4.4-4.4"/><path d="M4.8 19.2h14.4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4.6 19.4h4l10-10a2.4 2.4 0 0 0-3.4-3.4l-10 10z"/><path d="M13.8 7.4l2.8 2.8"/>',
  shield: '<path d="M12 3.6l7 2.6v5.6c0 4.2-2.8 7.4-7 8.6-4.2-1.2-7-4.4-7-8.6V6.2z"/><path d="M9 12l2.2 2.2 4-4"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2.2"/><path d="M10 3.4v3.6M14 3.4v3.6M10 17v3.6M14 17v3.6M3.4 10H7M3.4 14H7M17 10h3.6M17 14h3.6"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.4-5.3"/><path d="M19.4 4.6v4.2h-4.2"/>',
  dots: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  folderOpen: '<path d="M3.4 8.2c0-1 .8-1.8 1.8-1.8h3.2l1.6 1.9h6.8c1 0 1.8.8 1.8 1.8v1H6.6l-3.2 7.3z"/><path d="M3.4 18.4l3-7.3h15l-3 7.3z"/>',
};

function icon(name, size) {
  const p = ICON_PATHS[name];
  if (!p) return '';
  const s = size || 18;
  return `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${p}</svg>`;
}
