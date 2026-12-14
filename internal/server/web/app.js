'use strict';

// Interface icons share the same stroke settings.
const icons = {
  logo: '<path d="M3 9V3h8m3 0h7v7m0 4v7h-7m-4 0H3v-8m0 1h8V3m' +
    '0 11h10"/>',
  plan: '<rect x="3" y="4" width="18" height="16" rx="1"/>' +
    '<path d="M12 4v10H3m9 0h5"/>',
  folder: '<path d="M3 19V5h7l3 3h8v11z"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  download: '<path d="M12 4v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  more: '<path d="M5 12h.01m7 0h.01m7 0h.01" stroke-width="3"/>',
  select: '<path d="m5 3 14 10-7 1-3 6z"/>',
  pan: '<path d="M8 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 ' +
    '3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6c0 4' +
    '-2 6-6 6h-1c-2 0-3-1-4-2l-5-5a1.5 1.5 0 0 1 2-2l2 2"/' +
    '>',
  wall: '<path d="M3 5h18v14H3zm0 7h18M9 5v7m6 0v7"/>',
  door: '<path d="M4 21h16M6 21V4h11v17M6 4l8 3v14m-3-7h.01"/>',
  window: '<rect x="4" y="4" width="16" height="16" rx="1"/>' +
    '<path d="M12 4v16M4 12h16"/>',
  measure: '<path d="m3 15 12-12 6 6L9 21zM7 11l3 3m1-7 3 3m1-7 3 3"/>',
  radiator: '<rect x="3" y="6" width="18" height="12" rx="2"/>' +
    '<path d="M7 9v6m5-6v6m5-6v6"/>',
  outlet: '<rect x="4" y="4" width="16" height="16" rx="4"/>' +
    '<path d="M9 10v3m6-3v3"/>',
  plumbing: '<path d="M12 3c3 5 6 8 6 12a6 6 0 0 1-12 0c0-4 3-7 6-' +
    '12z"/>',
  shape: '<rect x="4" y="5" width="16" height="14"/>' +
    '<path d="M4 9h3m10 6h3"/>',
  connection: '<circle cx="12" cy="12" r="8"/>' +
    '<path d="M8 12h8m-4-4v8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>' +
    '<rect x="8" y="8" width="8" height="8" rx="1"/>',
  undo: '<path d="m8 5-5 5 5 5m-5-5h11a6 6 0 0 1 6 6v2"/>',
  redo: '<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v2"/>',
  help: '<circle cx="12" cy="12" r="9"/>' +
    '<path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/>',
  eye: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/>' +
    '<circle cx="12" cy="12" r="2.5"/>',
  eyeOff: '<path d="m3 3 18 18M10 6c1-.3 2-.3 2-.3 6 0 10 6.3 10' +
    ' 6.3s-1 2-3 3.5M6 7.5C3 9.5 2 12 2 12s4 6 10 6c1.5 0 ' +
    '3-.4 4-1"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/>',
  flipDimension: '<path d="M3 6h18M5 3v6m14-6v6"/>' +
    '<rect x="3" y="13" width="18" height="6" rx="1"/>',
  rotate: '<path d="M4 11a8 8 0 1 1 2 6M4 5v6h6"/>',
  grid: '<path d="M4 4h16v16H4zm0 5h16M4 15h16M9 4v16m6-16v16"/>',
};
const $ = (id) => document.getElementById(id);
const icon = (name) =>
  `<svg class="glyph" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.6" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${
    icons[name]
  }</svg>`;
document.querySelectorAll('[data-icon]').forEach((node) =>
  node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon))
);
const toolNames = {
  select: 'Auswählen',
  pan: 'Verschieben',
  measure: 'Messen',
  ...names,
};
const keys = {
  select: 'v',
  pan: 'h',
  wall: 'w',
  door: 't',
  window: 'f',
  measure: 'm',
  shape: 'r',
  connection: 'a',
};
const format = (value, digits = 2) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(
    value,
  );
const lengthLabel = (value) =>
  value >= 100 ? `${format(value / 100)} m` : `${format(value)} cm`;
const areaLabel = (value) => `${format(value / 10000)} m²`;
const escapeText = (value) =>
  String(value).replace(
    /[\uD800-\uDFFF]/gu,
    '\uFFFD',
  ).replace(
    /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,
    '\uFFFD',
  ).replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[
        char
      ],
  );
// JSON escapes characters that the HTML parser would normalize in IDs.
const idAttribute = (id) => escapeText(JSON.stringify(id));
const readId = (value) => value === undefined ? null : JSON.parse(value);
let selected = null,
  extraShapes = [],
  selectedRoom = null,
  tool = 'select',
  multiple = false,
  start = null,
  pointer = null,
  gesture = null;
let constrainWall = false;
let measurement = null, space = false, toastTimer, pendingAction = null;
const viewport = { x: 0, y: 0, zoom: 1, fitZoom: 1 };
const canvas = $('canvas');
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('toast').textContent = '';
  }, 4200);
}

function askAction(
  title,
  message,
  callback,
  value = null,
  submit = 'Bestätigen',
) {
  pendingAction = callback;
  $('action-title').textContent = title;
  $('action-message').textContent = message;
  $('action-message').hidden = !message;
  $('action-error').hidden = true;
  $('action-value').hidden = value === null;
  $('action-value').required = value !== null;
  $('action-value').value = value ?? '';
  $('action-submit').textContent = submit;
  $('action-dialog').showModal();
  if (value !== null) $('action-value').select();
}
$('action-form').onsubmit = (event) => {
  event.preventDefault();
  const value = $('action-value').value.trim();
  if ($('action-value').required && !value) {
    $('action-error').textContent = 'Gib einen Namen ein.';
    $('action-error').hidden = false;
    $('action-value').focus();
    return;
  }
  const action = pendingAction;
  $('action-dialog').close();
  action?.(value);
};
$('action-dialog').addEventListener('close', () => {
  pendingAction = null;
});
$('action-cancel').onclick = () => $('action-dialog').close();
const theme = $('theme');
const themeKey = 'grundriss.theme';
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(value) {
  theme.value = ['light', 'dark'].includes(value) ? value : 'system';
  document.documentElement.dataset.theme = theme.value === 'system'
    ? (systemTheme.matches ? 'dark' : 'light') : theme.value;
}
let savedTheme;
try {
  savedTheme = localStorage.getItem(themeKey);
} catch {
  // The system setting works even when browser storage is blocked.
}
applyTheme(savedTheme);
systemTheme.addEventListener('change', () => applyTheme(theme.value));
theme.onchange = () => {
  applyTheme(theme.value);
  try {
    localStorage.setItem(themeKey, theme.value);
  } catch {
    toast('Darstellung gilt nur für diese Sitzung.');
  }
};

document.querySelectorAll('details').forEach((menu) => {
  menu.querySelector('.menu').addEventListener('click', (event) => {
    if (event.target.closest('button')) menu.open = false;
  });
  menu.addEventListener('toggle', () => {
    if (menu.open) {
      document.querySelectorAll('details[open]').forEach((other) => {
        if (other !== menu) other.open = false;
      });
    }
  });
});
document.addEventListener(
  'click',
  (event) =>
    document.querySelectorAll('details[open]').forEach((menu) => {
      if (!menu.contains(event.target)) menu.open = false;
    }),
);
$('help').onclick = () => $('help-dialog').showModal();
$('undo').onclick = () => history(past, future);
$('redo').onclick = () => history(future, past);
$('fit').onclick = () => fitPlan();
$('zoom-out').onclick = () => zoomAt(1 / 1.2);
$('zoom-in').onclick = () => zoomAt(1.2);
document.addEventListener('DOMContentLoaded', () => {
  let lastSize = { width: canvas.clientWidth, height: canvas.clientHeight };
  new ResizeObserver(() => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    viewport.x += (width - lastSize.width) / 2;
    viewport.y += (height - lastSize.height) / 2;
    lastSize = { width, height };
    renderCanvas();
  }).observe(canvas);
  if (storageMessage) $('save-state').textContent = 'Entwurf nicht geladen';
  else save();
  refresh();
  fitPlan();
  if (storageMessage) toast(storageMessage);
});
