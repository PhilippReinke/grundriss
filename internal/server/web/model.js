'use strict';

const names = {
  wall: 'Wand',
  door: 'Tür',
  window: 'Fenster',
  connection: 'Anschluss',
  shape: 'Form',
};
const connectionTypes = {
  generic: 'Allgemein',
  outlet: 'Steckdose',
  plumbing: 'Wasseranschluss',
  radiator: 'Heizkörper',
};
const formTypes = { rectangle: 'Rechteck', ellipse: 'Ellipse' };
const legacyShapes = {
  bed: 'Bett',
  sofa: 'Sofa',
  wardrobe: 'Schrank',
  table: 'Tisch',
  washer: 'Waschmaschine',
  custom: 'Form',
};
const layers = {
  structure: ['Wände und Öffnungen', 'var(--ink)'],
  utilities: ['Anschlüsse', 'var(--muted)'],
  shapes: ['Formen', 'light-dark(#a3a3a3, #8692a1)'],
};
const groups = {
  structure: ['wall', 'door', 'window'],
  utilities: ['connection'],
  shapes: ['shape'],
};
const defaultSettings = () => ({
  grid: 10,
  snap: true,
  dimensions: true,
  layers: { structure: true, utilities: true, shapes: true },
});

const newId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const copy = (value) => JSON.parse(JSON.stringify(value));
const layerOf = (type) =>
  Object.keys(groups).find((key) => groups[key].includes(type));
const opening = (object) =>
  object.type === 'door' || object.type === 'window';

function emptyProject(name = 'Neue Wohnung') {
  const layout = { id: newId(), name: 'Variante 1', objects: [] };
  return {
    version: 3,
    units: 'cm',
    name,
    structure: [],
    utilities: [],
    roomLabels: [],
    layouts: [layout],
    activeLayoutId: layout.id,
    settings: defaultSettings(),
  };
}
// Convert older exports in memory before validating the current format.
function migrateProject(data) {
  if (![1, 2, 3].includes(data?.version)) return data;
  const plan = copy(data);
  const list = (value) => Array.isArray(value) ? value : [];
  plan.version = 3;
  for (const object of list(plan.utilities)) {
    if (data.version === 1 && object &&
      Object.hasOwn(connectionTypes, object.type) &&
      object.type !== 'generic') {
      object.kind = object.type;
      object.type = 'connection';
    }
    if (object?.type === 'connection') {
      delete object.iconPath;
      if (data.version === 3) continue;
      delete object.width;
      delete object.depth;
    }
  }
  if (data.version !== 1) return plan;
  for (const object of list(plan.structure)) {
    if (object?.type === 'wall') object.height = null;
  }
  for (const layout of list(plan.layouts)) {
    for (const object of list(layout?.objects)) {
      if (!object || !Object.hasOwn(legacyShapes, object.type)) continue;
      object.name ||= legacyShapes[object.type];
      object.type = 'shape';
      object.shape = 'rectangle';
    }
  }
  const visibility = plan.settings?.layers;
  if (visibility && Object.hasOwn(visibility, 'furniture')) {
    visibility.shapes = visibility.furniture;
    delete visibility.furniture;
  }
  return plan;
}

function openingOverlaps(structure) {
  const byWall = new Map(), overlaps = new Map();
  for (const object of structure.filter(opening)) {
    if (!byWall.has(object.wallId)) byWall.set(object.wallId, []);
    byWall.get(object.wallId).push({
      id: object.id,
      start: object.offset - object.width / 2,
      end: object.offset + object.width / 2,
    });
  }
  for (const [wallId, spans] of byWall) {
    spans.sort((a, b) => a.start - b.start);
    for (let i = 0; i < spans.length; i++) {
      const a = spans[i];
      for (let j = i + 1; j < spans.length && spans[j].start < a.end; j++) {
        const b = spans[j];
        const overlap = Math.min(a.end, b.end) - b.start;
        if (overlap > 0.00001) {
          overlaps.set(
            JSON.stringify([wallId, ...[a.id, b.id].sort()]),
            overlap,
          );
        }
      }
    }
  }
  return overlaps;
}

const wallsById = (structure) => new Map(
  structure.filter((item) => item.type === 'wall').map(
    (item) => [item.id, item],
  ),
);

// Existing local drafts can retain older collisions while they are fixed.
function validateProject(data, previous = null) {
  const fail = (message) => {
    throw new Error(message);
  };
  const record = (value) =>
    value && typeof value === 'object' && !Array.isArray(value);
  const number = (value, min, max) =>
    Number.isFinite(value) && value >= min && value <= max;
  const string = (value, max = 100) =>
    typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max;
  const fields = (value, allowed) =>
    record(value) &&
    Object.keys(value).every((key) => allowed.includes(key));
  const rootFields = [
    'version',
    'units',
    'name',
    'structure',
    'utilities',
    'roomLabels',
    'layouts',
    'activeLayoutId',
    'settings',
  ];
  if (
    !fields(data, rootFields) || data.version !== 3 ||
    data.units !== 'cm' ||
    !string(data.name)
  ) {
    fail(
      'Projektformat ungültig. Erwartet wird Version 3 mit Zentimetern.',
    );
  }
  if (
    ![data.structure, data.utilities, data.roomLabels, data.layouts].every(
      Array.isArray,
    ) || !data.layouts.length
  ) fail('Objektlisten oder Varianten fehlen.');
  const ids = new Set();
  const unique = (id) => {
    if (!string(id, 120) || ids.has(id)) {
      fail('Jede Variante und jedes Objekt braucht eine eindeutige ID.');
    }
    ids.add(id);
  };
  const point = (value) =>
    number(value.x, -1000000, 1000000) &&
    number(value.y, -1000000, 1000000);
  const checkObjects = (objects, layer) => {
    for (const object of objects) {
      if (!record(object) || !groups[layer].includes(object.type)) {
        fail('Ein Objekttyp passt nicht zu seiner Ebene.');
      }
      const allowed = [
        'id',
        'type',
        'name',
        'x',
        'y',
        'rotation',
      ];
      if (layer !== 'utilities') allowed.push('width', 'depth');
      if (opening(object)) {
        allowed.push('wallId', 'offset', 'hinge', 'swing', 'height');
      }
      if (object.type === 'window') allowed.push('sillHeight');
      if (object.type === 'wall') {
        allowed.push('height', 'dimensionFlipped');
        if ('dimensionFlipped' in object &&
          typeof object.dimensionFlipped !== 'boolean') {
          fail('Ungültige Seite der Wandbemaßung.');
        }
      }
      if (
        object.type === 'shape' && !Object.hasOwn(formTypes, object.shape)
      ) {
        fail('Unbekannte Form.');
      }
      if (object.type === 'shape') allowed.push('shape');
      if (object.type === 'connection') {
        allowed.push('kind', 'mountingHeight');
        if (!Object.hasOwn(connectionTypes, object.kind)) {
          fail('Unbekannter Anschlusstyp.');
        }
      }
      if (!fields(object, allowed)) {
        fail('Ein Objekt enthält unbekannte Felder.');
      }
      unique(object.id);
      const validSize = layer === 'utilities' ||
        (number(object.width, 0.1, 100000) &&
          (number(object.depth, 0.1, 100000) ||
            (layer === 'structure' && object.depth === null)));
      if (
        !point(object) || !validSize ||
        !number(object.rotation, 0, 360) || object.rotation === 360 ||
        ('name' in object && !string(object.name))
      ) {
        fail(
          'Ungültige Koordinaten, Maße, Winkel oder Name bei Objekt „' +
            object.id + '“.',
        );
      }
      if (
        object.type === 'wall' && object.height !== null &&
        !number(object.height, 0.1, 100000)
      ) fail('Ungültige Wandhöhe.');
      if (opening(object) && object.height != null &&
        !number(object.height, 0.1, 100000)) {
        fail('Die Öffnungshöhe muss größer als null sein.');
      }
      if (object.sillHeight != null &&
        !number(object.sillHeight, 0, 100000)) {
        fail('Ungültige Brüstungshöhe.');
      }
      if (object.mountingHeight != null &&
        !number(object.mountingHeight, 0, 100000)) {
        fail('Ungültige Montagehöhe.');
      }
    }
  };
  checkObjects(data.structure, 'structure');
  checkObjects(data.utilities, 'utilities');
  const walls = wallsById(data.structure);
  for (const object of data.structure.filter(opening)) {
    const wall = walls.get(object.wallId);
    if (
      !wall ||
      !number(
        object.offset,
        object.width / 2 - 0.00001,
        wall.width - object.width / 2 + 0.00001,
      ) ||
      !['start', 'end'].includes(object.hinge) ||
      ![-1, 1].includes(object.swing)
    ) {
      fail(
        'Eine Tür oder ein Fenster liegt außerhalb der zugehörigen Wand ' +
          'oder hat eine ungültige Öffnungsrichtung.',
      );
    }
    const top = (object.height ?? 0) + (object.sillHeight ?? 0);
    if (wall.height !== null && top > wall.height + 1e-8) {
      fail('Die Öffnung „' + object.id + '“ reicht über die Wandhöhe.');
    }
    if (
      distance(object, centerAt(wall, object.offset)) > 0.02 ||
      Math.abs(object.rotation - wall.rotation) > 0.002 ||
      (object.depth === null) !== (wall.depth === null) ||
      Math.abs(object.depth - wall.depth) > 0.002
    ) {
      fail(
        'Position, Winkel und Tiefe der Öffnung „' + object.id +
          '“ müssen zur Wand passen.',
      );
    }
  }
  for (const layout of data.layouts) {
    if (
      !fields(layout, ['id', 'name', 'objects']) || !string(layout.name) ||
      !Array.isArray(layout.objects)
    ) fail('Eine Variante ist ungültig.');
    unique(layout.id);
    checkObjects(layout.objects, 'shapes');
  }
  if (!data.layouts.some((layout) => layout.id === data.activeLayoutId)) {
    fail('Die aktive Variante fehlt.');
  }
  if (
    data.roomLabels.some((label) =>
      !fields(label, ['x', 'y', 'name']) || !point(label) ||
      !string(label.name)
    )
  ) fail('Eine Raumbeschriftung ist ungültig.');
  const s = data.settings;
  if (
    !fields(s, ['grid', 'snap', 'dimensions', 'layers']) ||
    !number(s.grid, 0.1, 10000) ||
    !fields(s.layers, Object.keys(layers)) ||
    [
      s.snap,
      s.dimensions,
      ...Object.keys(layers).map((key) => s.layers[key]),
    ]
      .some((value) => typeof value !== 'boolean')
  ) fail('Die Einstellungen für Raster oder Ebenen sind ungültig.');
  const overlaps = openingOverlaps(data.structure);
  if (overlaps.size) {
    const existing = previous
      ? openingOverlaps(previous.structure)
      : new Map();
    for (const [key, overlap] of overlaps) {
      if (overlap > (existing.get(key) || 0) + 0.00001) {
        fail(
          'Türen und Fenster auf derselben Wand ' +
            'dürfen sich nicht überlappen.',
        );
      }
    }
  }
  const junctions = openingJunctions(data.structure, walls);
  if (junctions.size) {
    const existing = previous
      ? openingJunctions(previous.structure, wallsById(previous.structure))
      : new Map();
    for (const [key, amount] of junctions) {
      if (amount > (existing.get(key) || 0) + 0.00001) {
        fail('Eine Tür oder ein Fenster liegt über einem Wandanschluss.');
      }
    }
  }
  return data;
}

const past = [], future = [];
const layout = () =>
  project.layouts.find((item) => item.id === project.activeLayoutId);
const currentObjects =
  () => [...project.structure, ...project.utilities, ...layout().objects];
const getObject = (id) =>
  currentObjects().find((object) => object.id === id);
const displayName = (object) =>
  object.name || connectionTypes[object.kind] || names[object.type];
function commit(before, previousViewport = null) {
  if (before && JSON.stringify(before) !== JSON.stringify(project)) {
    past.push({ project: before, viewport: previousViewport });
    if (past.length > 100) past.shift();
    future.length = 0;
  }
  save();
  refresh();
}
function edit(change) {
  const before = copy(project);
  const previousSelected = selected, previousShapes = extraShapes;
  const previousRoom = selectedRoom;
  try {
    change();
    validateProject(project, before);
  } catch (error) {
    project = before;
    selected = previousSelected;
    extraShapes = previousShapes;
    selectedRoom = previousRoom;
    refresh();
    toast(error.message);
    return false;
  }
  commit(before);
  return true;
}
function history(source, target) {
  if (!source.length || gesture) return;
  const entry = source.pop();
  target.push({
    project: copy(project),
    viewport: entry.viewport ? { ...viewport } : null,
  });
  project = entry.project;
  if (entry.viewport) Object.assign(viewport, entry.viewport);
  selectObject();
  selectedRoom = null;
  start = measurement = null;
  commit();
}
function syncOpening(object, wall) {
  Object.assign(object, roundPoint(centerAt(wall, object.offset)), {
    depth: wall.depth,
    rotation: wall.rotation,
  });
}
function syncWall(wall) {
  for (
    const object of project.structure.filter((item) =>
      item.wallId === wall.id
    )
  ) {
    if (object.width > wall.width) {
      throw new Error('Die Wand ist kürzer als eine ihrer Öffnungen.');
    }
    object.offset = clamp(
      object.offset,
      object.width / 2,
      wall.width - object.width / 2,
    );
    syncOpening(object, wall);
  }
}
function loadProject(data) {
  const before = copy(project);
  const previousViewport = { ...viewport };
  project = data;
  selectObject();
  selectedRoom =
    start =
    pointer =
    measurement =
      null;
  tool = 'select';
  multiple = false;
  commit(before, previousViewport);
  fitPlan();
}
