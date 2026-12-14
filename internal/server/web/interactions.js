'use strict';

function selectObject(id = null) {
  selected = id;
  extraShapes = [];
}
function selectedShapes() {
  if (!project.settings.layers.shapes) return [];
  return [selected, ...extraShapes].map(getObject).filter(
    (object) => object?.type === 'shape',
  );
}
function toggleShape(id) {
  const ids = selectedShapes().map((object) => object.id);
  const next = ids.includes(id) ? ids.filter((item) => item !== id)
    : [id, ...ids];
  selected = next[0] ?? null;
  extraShapes = next.slice(1);
  selectedRoom = null;
}

function selectionRect(start, end) {
  return {
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    right: Math.max(start.x, end.x),
    bottom: Math.max(start.y, end.y),
  };
}

function selectInRect(rectangle, additive) {
  const { left, top, right, bottom } = rectangle;
  const ids = new Set(additive
    ? selectedShapes().map((object) => object.id) : []);
  if (project.settings.layers.shapes) {
    for (const object of layout().objects) {
      if (object.x >= left && object.x <= right &&
        object.y >= top && object.y <= bottom) {
        ids.add(object.id);
      }
    }
  }
  const [first, ...others] = ids;
  selected = first ?? null;
  extraShapes = others;
  selectedRoom = null;
}

const layerVisible = (type) => project.settings.layers[layerOf(type)];
const toolHint = {
  select: 'Klicken zum Auswählen · auf freier Fläche einen Rahmen ziehen',
  pan: 'Ziehen, um den Plan zu verschieben',
  wall: 'Anfang und Ende anklicken · Umschalt für 45°-Schritte',
  door: 'Eine Wand für die Tür anklicken',
  window: 'Eine Wand für das Fenster anklicken',
  measure: 'Zwei Punkte für die Messung anklicken',
};
function refreshTools() {
  canvas.dataset.tool = tool;
  $('wall-options').hidden = tool !== 'wall';
  document.querySelectorAll('[data-tool-button]').forEach((button) => {
    const active = button.dataset.toolButton === tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  });
  renderShapePicker();
  $('instructions').textContent = start
    ? (tool === 'wall' ? 'Endpunkt anklicken · Umschalt für 45°-Schritte'
      : 'Endpunkt anklicken · Esc bricht ab')
    : multiple ? 'Formen anklicken oder Rahmen um ihre Mittelpunkte ziehen'
    : toolHint[tool] || `${toolNames[tool]} im Plan platzieren`;
}
function setTool(type, multi = false) {
  tool = type;
  multiple = multi;
  space = false;
  start = pointer = null;
  refreshTools();
  renderCanvas();
}
function screenPoint(event) {
  const box = canvas.getBoundingClientRect();
  return xy(event.clientX - box.left, event.clientY - box.top);
}
function worldPoint(p) {
  return xy(
    (p.x - viewport.x) / viewport.zoom,
    (p.y - viewport.y) / viewport.zoom,
  );
}
function roundPoint(p) {
  return xy(round(p.x), round(p.y));
}
let freeMove = false;
function snapping() {
  return project.settings.snap && !freeMove;
}
function gridPoint(p) {
  const { grid } = project.settings;
  return roundPoint(
    snapping()
      ? xy(Math.round(p.x / grid) * grid, Math.round(p.y / grid) * grid)
      : p,
  );
}
function objectAt(event, point) {
  const readObjectId = (element) =>
    readId(element.closest('[data-object]')?.dataset.object);
  let id = readObjectId(event.target);
  if (!event.target.classList.contains('wall-target')) return id;
  // Enlarged wall targets can overlap at corners when zoomed out.
  let nearest = Infinity;
  const hits = document.elementsFromPoint(event.clientX, event.clientY);
  for (const hit of hits) {
    const wall = getObject(readObjectId(hit));
    if (wall?.type !== 'wall') continue;
    const offset = projectOnWall(point, wall);
    const delta = distance(point, centerAt(wall, offset));
    if (delta < nearest) {
      nearest = delta;
      id = wall.id;
    }
  }
  return id;
}

function nearestWall(p, extra = 0) {
  let nearest = null;
  for (
    const wall of project.structure.filter((object) =>
      object.type === 'wall'
    )
  ) {
    const offset = projectOnWall(p, wall);
    const delta = distance(p, centerAt(wall, offset));
    if (
      delta <= wall.depth / 2 + extra && (!nearest || delta < nearest.delta)
    ) nearest = { wall, offset, delta };
  }
  return nearest;
}
function snapWallEnd(point, accepts = () => true) {
  if (freeMove || !project.settings.layers.structure) return null;
  let closest = null;
  let threshold = 9 / viewport.zoom;
  for (const wall of project.structure) {
    if (wall.type !== 'wall') continue;
    for (const end of [xy(wall.x, wall.y), wallEnd(wall)]) {
      const gap = distance(point, end);
      if (gap <= threshold && accepts(end, wall)) {
        closest = end;
        threshold = gap;
      }
    }
  }
  return closest;
}

function snapPoint(p, toWalls = false) {
  if (toWalls && snapping() && project.settings.layers.structure) {
    const end = snapWallEnd(p);
    if (end) return roundPoint(end);
    const radius = 9 / viewport.zoom;
    const wall = nearestWall(p, radius / 2);
    if (wall) {
      const snappedOffset = clamp(
        Math.round(wall.offset / project.settings.grid) *
          project.settings.grid,
        0,
        wall.wall.width,
      );
      return roundPoint(centerAt(wall.wall, snappedOffset));
    }
  }
  return gridPoint(p);
}
function wallPoint(p, constrain = false) {
  if (!start || !constrain) return snapWallEnd(p) ?? snapPoint(p, true);
  const delta = sub(p, start);
  const step = Math.round(Math.atan2(delta.y, delta.x) / (Math.PI / 4));
  const direction = axis(step * 45);
  const endpoint = snapWallEnd(p, end => {
    const offset = sub(end, start);
    return dot(offset, direction) > 0 && Math.abs(cross(direction, offset)) < .001;
  });
  if (endpoint) return endpoint;
  let length = dot(delta, direction);
  if (snapping()) {
    const grid = project.settings.grid * (step % 2 ? Math.SQRT2 : 1);
    length = Math.round(length / grid) * grid;
  }
  return add(start, mul(direction, length));
}

function createObject(type, p) {
  const layer = layerOf(type);
  if (!layer) return;
  const dimensions = {
    shape: [100, 60],
    door: [90, null],
    window: [120, null],
  };
  const object = {
    id: newId(),
    type,
    ...gridPoint(p),
    rotation: 0,
  };
  if (type !== 'connection') {
    const [width, depth] = dimensions[type];
    Object.assign(object, { width, depth });
  }
  if (type === 'shape') object.shape = 'rectangle';
  if (type === 'connection') {
    object.kind = 'generic';
    object.mountingHeight = null;
  }
  if (opening(object)) {
    const match = nearestWall(p, 9 / viewport.zoom);
    if (!match) {
      toast('Setze die Öffnung auf eine Wand.');
      return;
    }
    const { wall, offset } = match;
    object.width = Math.min(object.width, wall.width);
    const wanted = snapping()
      ? Math.round(offset / project.settings.grid) * project.settings.grid
      : offset;
    Object.assign(object, {
      wallId: wall.id,
      offset: clamp(
        round(wanted),
        object.width / 2,
        wall.width - object.width / 2,
      ),
      hinge: 'start',
      swing: 1,
      height: null,
    });
    if (type === 'window') object.sillHeight = null;
    syncOpening(object, wall);
  }
  if (
    edit(() => {
      project.settings.layers[layer] = true;
      (layer === 'shapes' ? layout().objects : project[layer]).push(object);
      selectObject(object.id);
      selectedRoom = null;
    })
  ) setTool('select');
}
function drawingDepth() {
  const depth = optionalNumber($('wall-depth').value ?? '');
  if (depth !== null && (depth < .1 || depth > 100000)) {
    throw new Error('Wandstärke zwischen 0,1 und 100000 cm eingeben.');
  }
  return depth;
}

$('wall-depth').oninput = () => {
  if (start && tool === 'wall') renderCanvas();
};

// Two measured inside edges can terminate on opposite faces of the
// new wall. Only infer this when both ends match and the depth is exact.
function wallSpan(a, b, depth) {
  if (!depth || freeMove || !project.settings.layers.structure) return [a, b];
  const touches = (wall, p) => wall.type === 'wall' &&
    (distance(wall, p) < .02 || distance(wallEnd(wall), p) < .02);
  for (const wall of project.structure) {
    if (!touches(wall, a)) continue;
    const u = axis(wall.rotation);
    const offset = dot(sub(b, a), u);
    if (Math.abs(Math.abs(offset) - depth) > .02) continue;
    if (!project.structure.some(other => other !== wall && touches(other, b) &&
      Math.abs(cross(u, axis(other.rotation))) < 1e-8)) continue;
    const half = mul(u, offset / 2);
    return [add(a, half), sub(b, half)];
  }
  return [a, b];
}

function place(p, constrain = false) {
  if (tool === 'wall' || tool === 'measure') {
    let depth = null;
    if (tool === 'wall') {
      try { depth = drawingDepth(); }
      catch (error) { toast(error.message); return; }
    }
    let end = tool === 'wall' ? wallPoint(p, constrain) : snapPoint(p, true);
    if (!start) {
      start = end;
      if (tool === 'measure') measurement = null;
      refresh();
      return;
    }
    let a = start;
    if (depth) [a, end] = wallSpan(a, end, depth);
    const width = round(distance(a, end));
    if (width < .1) {
      toast('Wähle einen weiter entfernten Endpunkt.');
      return;
    }
    start = null;
    if (tool === 'measure') {
      measurement = { a, b: end };
      refresh();
      return;
    }
    const object = {
      id: newId(),
      type: 'wall',
      ...a,
      width,
      depth,
      height: null,
      rotation: normAngle(
        Math.atan2(end.y - a.y, end.x - a.x) * 180 / Math.PI,
      ),
    };
    edit(() => {
      project.settings.layers.structure = true;
      project.structure.push(object);
      selectObject(object.id);
      selectedRoom = null;
    });
  } else {
    createObject(tool, p);
  }
}
function duplicateShapes() {
  const source = selectedShapes();
  if (!source.length || gesture) return;
  const extent = bounds(source.flatMap(objectPoints));
  const { snap, grid } = project.settings;
  const clearStep = (size) => snap
    ? Math.ceil((size + 20) / grid) * grid
    : size + 20;
  const dx = clearStep(extent.width), dy = clearStep(extent.height);
  const offsets = [xy(dx, 0), xy(-dx, 0), xy(0, dy), xy(0, -dy)];
  const offset = offsets.find((step) => source.every((object) => {
    const p = add(object, step);
    return Math.abs(p.x) <= 1000000 && Math.abs(p.y) <= 1000000;
  }));
  if (!offset) {
    toast('Die Kopien passen nicht in den verfügbaren Koordinatenbereich.');
    return;
  }
  const copies = source.map((object) => ({
    ...object, id: newId(), ...add(object, offset),
  }));
  if (edit(() => {
    layout().objects.push(...copies);
    selected = copies[0].id;
    extraShapes = copies.slice(1).map((object) => object.id);
  })) {
    const points = copies.flatMap(objectPoints);
    const offscreen = points.some((p) => {
      const x = viewport.x + p.x * viewport.zoom;
      const y = viewport.y + p.y * viewport.zoom;
      return x < 12 || x > canvas.clientWidth - 12 ||
        y < 12 || y > canvas.clientHeight - 12;
    });
    if (offscreen) {
      fitPlan(bounds([...points, ...source.flatMap(objectPoints)]));
    }
    if (tool !== 'select') setTool('select');
    toast(copies.length === 1 ? 'Form dupliziert.'
      : `${copies.length} Formen dupliziert.`);
  }
}
function deleteSelected() {
  const object = getObject(selected);
  if (!object) return;
  edit(() => {
    const layer = layerOf(object.type);
    if (layer === 'shapes') {
      const ids = new Set(selectedShapes().map((item) => item.id));
      layout().objects = layout().objects.filter(
        (item) => !ids.has(item.id),
      );
    } else {project[layer] = project[layer].filter((item) =>
        item !== object && item.wallId !== object.id
      );}
    selectObject();
  });
}
function resizeWall(wall, delta) {
  const { original, before, resizeSide } = gesture;
  const fromStart = resizeSide === 'start';
  const u = axis(original.rotation);
  const change = dot(delta, u) * (fromStart ? -1 : 1);
  const { grid } = project.settings;
  const step = snapping() ? Math.round(change / grid) * grid : round(change);
  // Keep openings fixed in the plan, even when the wall start moves.
  const cuts = before.structure.filter(item => item.wallId === wall.id);
  let minimum = .1;
  for (const cut of cuts) {
    const distanceToFixedEnd = fromStart
      ? original.width - cut.offset : cut.offset;
    minimum = Math.max(minimum, distanceToFixedEnd + cut.width / 2);
  }
  const endpoint = fromStart ? original : wallEnd(original);
  const fixed = fromStart ? wallEnd(original) : original;
  const direction = fromStart ? mul(u, -1) : u;
  const target = add(endpoint, delta);
  const magnet = snapWallEnd(target, (end, other) => {
    if (other.id === wall.id) return false;
    const offset = sub(end, fixed);
    const length = dot(offset, direction);
    return length >= minimum && length <= 100000 &&
      Math.abs(cross(direction, offset)) < .001;
  });
  const length = magnet ? dot(sub(magnet, fixed), direction) : original.width + step;
  wall.width = clamp(length, minimum, 100000);
  if (fromStart) {
    const shift = original.width - wall.width;
    Object.assign(wall, centerAt(original, shift));
    for (const cut of cuts) getObject(cut.id).offset = cut.offset - shift;
  }
}
function beginDragCopy() {
  const sources = gesture.shapes ?? [gesture.original];
  const copies = sources.map(source => ({ ...source, id: newId() }));
  for (const object of copies) {
    const layer = layerOf(object.type);
    (layer === 'shapes' ? layout().objects : project[layer]).push(object);
    if (object.type !== 'wall') continue;
    const openings = gesture.before.structure.filter(item => item.wallId === gesture.original.id);
    for (const cut of openings) {
      project.structure.push({ ...cut, id: newId(), wallId: object.id });
    }
  }
  gesture.sourceSelection = { selected, extraShapes };
  const index = sources.findIndex(source => source.id === selected);
  selected = copies[index].id;
  extraShapes = copies.filter(object => object.id !== selected).map(object => object.id);
  if (gesture.shapes) gesture.shapes = copies.map(copy);
}

function dragObject(p) {
  const object = getObject(selected);
  const original = gesture.original;
  const delta = sub(p, gesture.origin);
  if (gesture.mode === 'move-group') {
    const translation = gridPoint(delta);
    for (const shape of gesture.shapes) {
      Object.assign(getObject(shape.id), add(shape, translation));
    }
  } else if (gesture.mode === 'resize' && object.type === 'wall') {
    resizeWall(object, delta);
  } else if (gesture.mode === 'resize') {
    const u = axis(original.rotation), v = normal(u);
    const pivot = add(
      original,
      add(mul(u, -original.width / 2), mul(v, -original.depth / 2)),
    );
    const rounding = (value) =>
      snapping()
        ? Math.round(value / project.settings.grid) * project.settings.grid
        : value;
    object.width = clamp(
      round(rounding(original.width + dot(delta, u))),
      .1,
      100000,
    );
    object.depth = clamp(
      round(rounding(original.depth + dot(delta, v))),
      .1,
      100000,
    );
    Object.assign(
      object,
      roundPoint(
        add(pivot, add(mul(u, object.width / 2), mul(v, object.depth / 2))),
      ),
    );
  } else if (opening(object)) {
    const wall = getObject(object.wallId);
    const offset = original.offset + dot(delta, axis(wall.rotation));
    const grid = project.settings.grid;
    object.offset = clamp(
      round(
        snapping() ? Math.round(offset / grid) * grid : offset,
      ),
      object.width / 2,
      wall.width - object.width / 2,
    );
    syncOpening(object, wall);
  } else {
    Object.assign(object, gridPoint(add(original, delta)));
    if (object.type === 'wall') syncWall(object);
  }
}
canvas.addEventListener('pointerdown', (event) => {
  if (gesture || ![0, 1].includes(event.button)) return;
  event.preventDefault();
  canvas.focus({ preventScroll: true });
  freeMove = !!(event.ctrlKey || event.metaKey);
  const screen = screenPoint(event), p = worldPoint(screen);
  if (tool === 'pan' || space || event.button === 1) {
    gesture = {
      mode: 'pan',
      pointerId: event.pointerId,
      screen,
      x: viewport.x,
      y: viewport.y,
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
    return;
  }
  if (tool !== 'select') {
    place(p, event.shiftKey);
    return;
  }
  const grip = event.target.closest('[data-resize]');
  const handle = event.altKey ? null : grip;
  const id = grip ? selected : objectAt(event, p);
  const room = event.target.closest('[data-room]')?.dataset.room;
  const additive = event.shiftKey || (freeMove && !id);
  const group = selectedShapes();
  const alreadySelected = group.some((item) => item.id === id);
  if (!handle && (!id || (!event.altKey && (additive || (multiple && !alreadySelected))))) {
    gesture = {
      mode: 'marquee',
      pointerId: event.pointerId,
      screen,
      origin: p,
      end: p,
      additive: additive || multiple,
      shapeOnClick: getObject(id)?.type === 'shape' ? id : null,
      room: room === undefined ? null : Number(room),
      moved: false,
    };
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  const toggleSelection = freeMove && !handle && !event.altKey &&
    getObject(id)?.type === 'shape' ? { selected, extraShapes } : null;
  const moveGroup = group.length > 1 &&
    alreadySelected;
  if (moveGroup) {
    selected = id;
    extraShapes = group.filter((item) => item.id !== id).map(
      (item) => item.id,
    );
  } else if (!handle) selectObject(id);
  selectedRoom = selected || room === undefined ? null : Number(room);
  const object = getObject(selected);
  if (object) {
    gesture = {
      mode: moveGroup ? 'move-group' : handle ? 'resize' : 'move',
      resizeSide: handle?.dataset.resize,
      pointerId: event.pointerId,
      screen,
      origin: p,
      original: copy(object),
      shapes: moveGroup ? copy(group) : null,
      toggleSelection,
      toggleOnClick: (multiple || toggleSelection) && !event.altKey ? id : null,
      duplicate: event.altKey && !handle,
      before: copy(project),
      moved: false,
    };
    if (!handle) $('canvas-selection').innerHTML = selectionMarkup();
    inspector();
    canvas.setPointerCapture(event.pointerId);
    return;
  }
  refresh();
});
canvas.addEventListener('pointermove', (event) => {
  const screen = screenPoint(event), p = worldPoint(screen);
  freeMove = !!(event.ctrlKey || event.metaKey);
  pointer = p;
  constrainWall = !!event.shiftKey;
  $('coords').textContent = `X ${format(p.x, 1)} · Y ${format(p.y, 1)} cm`;
  if (!gesture) {
    if (start) renderCanvas();
    return;
  }
  if (gesture.pointerId !== event.pointerId) return;
  if (gesture.mode === 'pan') {
    viewport.x = gesture.x + screen.x - gesture.screen.x;
    viewport.y = gesture.y + screen.y - gesture.screen.y;
  } else {
    if (!gesture.moved && distance(screen, gesture.screen) < 3) return;
    if (!gesture.moved && gesture.duplicate) beginDragCopy();
    gesture.moved = true;
    if (gesture.mode === 'marquee') gesture.end = p;
    else dragObject(p);
  }
  renderCanvas();
});
function endGesture(cancel = false) {
  if (!gesture) return;
  const active = gesture;
  const { before, moved, pointerId, toggleOnClick } = gesture;
  gesture = null;
  if (canvas.hasPointerCapture(pointerId)) {
    canvas.releasePointerCapture(pointerId);
  }
  canvas.classList.remove('dragging');
  if (active.mode === 'marquee' && !cancel) {
    if (moved) {
      const rectangle = selectionRect(active.origin, active.end);
      selectInRect(rectangle, active.additive);
    } else if (active.shapeOnClick) {
      toggleShape(active.shapeOnClick);
    } else if (!active.additive) {
      selectObject();
      selectedRoom = active.room;
    }
  }
  if (before && moved) {
    if (!cancel) {
      try {
        validateProject(project, before);
        commit(before);
        return;
      } catch (error) {
        toast(error.message);
      }
    }
    project = before;
    if (active.sourceSelection) ({ selected, extraShapes } = active.sourceSelection);
  }
  if (!moved && active.toggleSelection) {
    ({ selected, extraShapes } = active.toggleSelection);
  }
  if (!cancel && !moved && toggleOnClick) toggleShape(toggleOnClick);
  refresh();
}
canvas.addEventListener('pointerup', (event) => {
  if (gesture?.pointerId !== event.pointerId) return;
  if (gesture.mode === 'marquee') {
    const screen = screenPoint(event);
    gesture.moved ||= distance(screen, gesture.screen) >= 3;
    gesture.end = worldPoint(screen);
  }
  endGesture();
});
canvas.addEventListener('pointercancel', (event) => {
  if (gesture?.pointerId === event.pointerId) endGesture(true);
});
canvas.addEventListener('lostpointercapture', (event) => {
  if (gesture?.pointerId === event.pointerId) endGesture(true);
});
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (gesture) return;
  const p = screenPoint(event);
  zoomAt(Math.exp(-clamp(event.deltaY, -160, 160) * .003), p.x, p.y);
}, { passive: false });
function toolButton(type) {
  const hint = keys[type] ? ` (${keys[type].toUpperCase()})` : '';
  return `<button class="tool" data-tool-button="${type}" title="${
    toolNames[type] + hint
  }">${icon(type)}<span>${toolNames[type]}</span>${
    hint ? `<kbd>${keys[type].toUpperCase()}</kbd>` : ''
  }</button>`;
}
$('tools-main').innerHTML = [
  'select',
  'pan',
  'wall',
  'door',
  'window',
  'connection',
  'shape',
  'measure',
].map(toolButton).join('');
document.querySelectorAll('[data-tool-button]').forEach((button) => {
  button.addEventListener(
    'click',
    () => setTool(button.dataset.toolButton),
  );
});
$('multi-select').onclick = () => setTool('select', !multiple);
$('shape-choices').onchange = (event) => {
  const id = readId(event.target.dataset.shapeId);
  if (!id) return;
  toggleShape(id);
  refresh();
};
$('duplicate-selection').onclick = duplicateShapes;

function updateFreeMove(value) {
  if (freeMove === value) return;
  freeMove = value;
  if (!pointer) return;
  if (gesture?.moved && ['move', 'move-group', 'resize'].includes(gesture.mode)) {
    dragObject(pointer);
    renderCanvas();
  } else if (start) renderCanvas();
}

function updateWallConstraint(value) {
  if (constrainWall === value) return;
  constrainWall = value;
  if (tool === 'wall' && start && pointer) renderCanvas();
}

function nudge(delta) {
  const object = getObject(selected);
  edit(() => {
    if (opening(object)) {
      const wall = getObject(object.wallId);
      object.offset += dot(delta, axis(wall.rotation));
      syncWall(wall);
    } else {
      const items = object.type === 'shape' ? selectedShapes() : [object];
      for (const item of items) Object.assign(item, add(item, delta));
      if (object.type === 'wall') syncWall(object);
    }
  });
}

document.addEventListener('keydown', (event) => {
  if (
    document.querySelector('dialog[open]') ||
    event.target.closest('input,select,textarea,[contenteditable]')
  ) return;
  const key = event.key.toLowerCase();
  if (key === 'control' || key === 'meta') updateFreeMove(true);
  if (key === 'shift') updateWallConstraint(true);
  if ((event.ctrlKey || event.metaKey) && key === 'd' &&
    selectedShapes().length && !gesture) {
    event.preventDefault();
    duplicateShapes();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
    event.preventDefault();
    if (key === 'y' || event.shiftKey) history(future, past);
    else history(past, future);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const arrows = {
    arrowleft: xy(-1, 0), arrowright: xy(1, 0),
    arrowup: xy(0, -1), arrowdown: xy(0, 1),
  };
  if (arrows[key] && !gesture && !start && getObject(selected)) {
    event.preventDefault();
    nudge(mul(arrows[key], event.shiftKey ? project.settings.grid : 1));
    return;
  }
  if (key === ' ' && !event.target.closest('button,summary')) {
    space = true;
    event.preventDefault();
  }
  if (key === 'escape') {
    if (gesture) endGesture(true);
    else if (start || measurement) {
      start = measurement = null;
      refresh();
    } else {
      selectObject();
      selectedRoom = null;
      setTool('select');
      refresh();
    }
  }
  if ((key === 'delete' || key === 'backspace') && selected && !gesture) {
    event.preventDefault();
    deleteSelected();
  }
  const type = Object.keys(keys).find((item) => keys[item] === key);
  if (type && !gesture) setTool(type);
});
document.addEventListener('keyup', (event) => {
  updateFreeMove(!!(event.ctrlKey || event.metaKey));
  if (event.key === ' ') space = false;
  if (event.key === 'Shift') updateWallConstraint(false);
});
window.addEventListener('blur', () => {
  freeMove = false;
  space = false;
  updateWallConstraint(false);
});
