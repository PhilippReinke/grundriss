'use strict';

const sceneStyle = `
text {
  font-family: system-ui,sans-serif;
  pointer-events: none;
}
.room-floor {
  fill: #fff;
}
.room-floor.alt {
  fill: #fafafa;
}
.room-floor.chosen {
  fill: #e9e9e9;
}
.room-title {
  font-size: 15px;
  font-weight: 650;
  fill: #222;
  text-anchor: middle;
}
.room-area {
  font-size: 14px;
  fill: #555;
  text-anchor: middle;
}
.wall {
  fill: #252525;
}
.wall.selected {
  fill: #666;
}
.wall-axis {
  fill: none;
  stroke: #252525;
  stroke-width: 2;
}
.wall-axis.selected {
  stroke: #666;
  stroke-dasharray: 6 3;
}
.opening .leaf {
  fill: none;
  stroke: #383838;
  stroke-width: 2;
}
.opening .swing {
  fill: none;
  stroke: #777;
  stroke-width: 1.15;
  stroke-dasharray: 4 3;
}
.window .frame {
  fill: #eee;
  stroke: #555;
  stroke-width: 1.4;
}
.shape-body {
  fill: #e8e8e8;
  stroke: #555;
  stroke-width: 1.4;
}
.shape-title {
  font-size: 12px;
  fill: #222;
  text-anchor: middle;
}
.shape-size {
  font-size: 10px;
  fill: #555;
  text-anchor: middle;
}
.utility .body {
  fill: #fff;
  stroke: #444;
  stroke-width: 1.3;
  vector-effect: non-scaling-stroke;
}
.utility-icon {
  fill: none;
  stroke: #222;
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.dim {
  fill: none;
  stroke: #777;
  stroke-width: .9;
}
.dim-text {
  fill: #444;
  font-size: 13px;
  font-weight: 550;
  text-anchor: middle;
  paint-order: stroke;
  stroke: #fff;
  stroke-width: 4;
  stroke-linejoin: round;
}
.measure .dim {
  stroke: #111;
  stroke-width: 1.4;
}
.measure .dim-text {
  fill: #111;
  font-size: 15px;
}
.select-outline {
  fill: none;
  stroke: #111;
  stroke-width: 1.7;
  stroke-dasharray: 6 3;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}
.marquee {
  fill: #000;
  fill-opacity: .08;
  stroke: #222;
  stroke-dasharray: 4 3;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
  pointer-events: none;
}
.resize-handle {
  fill: #fff;
  stroke: #111;
  stroke-width: 1.7;
  cursor: nwse-resize;
}
.target {
  fill: transparent;
  stroke: none;
  pointer-events: all;
}
.preview {
  fill: none;
  stroke: #333;
  opacity: .65;
  pointer-events: none;
}
.dimensions,
.labels {
  pointer-events: none;
}
`;
const transform = (x, y, angle = 0) =>
  `translate(${x} ${y}) rotate(${angle})`;
const polygonPath = (points) =>
  'M' + points.map((p) => `${p.x},${p.y}`).join('L') + 'Z';
const objectAttrs = (object, interactive) =>
  interactive ? ` data-object="${idAttribute(object.id)}"` : '';
const rect = (x, y, width, height, cls, r = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${
    Math.min(r, width / 2, height / 2)
  }" class="${cls}"/>`;
const textAt = (x, y, text, cls, extra = '') =>
  `<text x="${x}" y="${y}" class="${cls}" ${extra}>${
    escapeText(text)
  }</text>`;
const labelRotation = (angle) => angle > 90 && angle <= 270 ? 180 : 0;
const dimensionLength = (value) =>
  value >= 100 ? `${format(value / 100, 5)} m` : `${format(value, 3)} cm`;
function dimension(a, b, offset, label, cls = '') {
  const size = distance(a, b);
  if (size < .02) return '';
  const angle = normAngle(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI);
  const end = offset + Math.sign(offset || 1) * 4;
  const textWidth = label.length * 7 + 6;
  return `<g class="${cls}" transform="${
    transform(a.x, a.y, angle)
  }"><path class="dim" d="M0 0V${end} M${size} 0V${end}
      M0 ${offset}H${size} M-3 ${
    offset + 3
  }l6 -6 M${size - 3} ${offset + 3}l6 -6"/>${
    textAt(
      size / 2,
      offset,
      label,
      'dim-text',
      `dy=".34em" transform="rotate(${labelRotation(angle)} ${
        size / 2
      } ${offset})" ${
        size < textWidth && !cls
          ? 'textLength="' + Math.max(size, 24) +
            '" lengthAdjust="spacingAndGlyphs"'
          : ''
      }`,
    )
  }</g>`;
}
function doorLeaf(object) {
  const { width: w, hinge, swing } = object;
  const start = hinge === 'start' ? -w / 2 : w / 2, end = -start;
  const arcFlag = (hinge === 'start' ? swing === 1 : swing === -1) ? 1 : 0;
  return `<path class="leaf" d="M${start} 0v${
    swing * w
  }"/><path class="swing" d="M${end} 0 A${w} ${w} 0 0 ${arcFlag} ${start} ${
    swing * w
  }"/>`;
}
function openingShape(object, interactive) {
  const w = object.width, d = object.depth ?? 4;
  const frame = object.type === 'window'
    ? rect(-w / 2, -d / 2, w, d, 'frame') +
      `<path class="leaf" d="M${-w / 2} 0H${w / 2}"/>`
    : doorLeaf(object);
  return `<g class="opening ${object.type}" transform="${
    transform(object.x, object.y, object.rotation)
  }"${objectAttrs(object, interactive)}>${frame}${
    interactive
      ? rect(-w / 2, -Math.max(d / 2, 8), w, Math.max(d, 16), 'target')
      : ''
  }</g>`;
}
function wallShape(object, openings, interactive) {
  const depth = object.depth;
  const selectedClass = interactive && selected === object.id
    ? ' selected'
    : '';
  const part = (from, to) => {
    if (to - from < 1e-8) return '';
    const body = depth !== null
      ? rect(
        from,
        -depth / 2,
        to - from,
        depth,
        'wall' + selectedClass,
      )
      : `<path class="wall-axis${selectedClass}" d="M${from} 0H${to}"/>`;
    const hitDepth = 14 / viewport.zoom;
    return interactive && hitDepth > (depth ?? 0)
      ? body + rect(
        from, -hitDepth / 2, to - from, hitDepth, 'target wall-target',
      )
      : body;
  };
  let body = '', cursor = 0;
  for (const cut of openings) {
    body += part(cursor, cut.offset - cut.width / 2);
    cursor = Math.max(cursor, cut.offset + cut.width / 2);
  }
  body += part(cursor, object.width);
  return `<g transform="${transform(object.x, object.y, object.rotation)}"${
    objectAttrs(object, interactive)
  }>${body}</g>`;
}
function formShape(object, interactive) {
  const { width: w, depth: d } = object;
  const body = object.shape === 'ellipse'
    ? `<ellipse rx="${w / 2}" ry="${d / 2}" class="shape-body"/>`
    : rect(-w / 2, -d / 2, w, d, 'shape-body');
  return `<g class="shape" transform="${
    transform(object.x, object.y, object.rotation)
  }"${objectAttrs(object, interactive)}>${body}</g>`;
}
function utilityShape(object, interactive) {
  const { kind } = object;
  const mark = icons[kind === 'generic' ? 'connection' : kind];
  const radius = interactive ? 10 / viewport.zoom : 10;
  const size = radius * 1.6;
  const symbol = `<svg x="${-size / 2}" y="${
    -size / 2
  }" width="${size}" height="${size}" viewBox="0 0 24 24"
    class="utility-icon" overflow="hidden">${mark}</svg>`;
  return `<g class="utility" transform="${
    transform(object.x, object.y, object.rotation)
  }"${objectAttrs(object, interactive)}>
    <circle r="${radius}" class="body"/>${symbol}${
    interactive
      ? `<circle r="${radius * 1.25}" class="target"/>`
      : ''
  }</g>`;
}
function selectionShape(object, resize) {
  if (object.type === 'connection') {
    return `<circle cx="${object.x}" cy="${object.y}" r="${
      14 / viewport.zoom
    }" class="select-outline" vector-effect="non-scaling-stroke"/>`;
  }
  const w = object.width,
    d = object.depth ?? 4,
    x = object.type === 'wall' ? 0 : -w / 2;
  const pad = 3 / viewport.zoom;
  const outline = rect(
    x - pad, -d / 2 - pad, w + 2 * pad, d + 2 * pad, 'select-outline', 2,
  );
  if (resize && object.type === 'wall') {
    const grip = (position, side) =>
      `<circle class="resize-handle" style="cursor: grab" cx="${position}"
        r="${6 / viewport.zoom}" data-resize="${side}">
        <title>Zum Ändern der Wandlänge ziehen</title></circle>`;
    return `<g transform="${transform(object.x, object.y, object.rotation)}">
      ${outline}${grip(0, 'start')}${grip(w, 'end')}</g>`;
  }
  const handle = resize && object.type === 'shape'
    ? `<rect x="${w / 2 - 5 / viewport.zoom}" y="${
      d / 2 - 5 / viewport.zoom
    }" width="${10 / viewport.zoom}" height="${
      10 / viewport.zoom
    }" class="resize-handle" data-resize="true"/>`
    : '';
  return `<g transform="${
    transform(object.x, object.y, object.rotation)
  }">${outline}${handle}</g>`;
}
function scene(interactive) {
  const visibility = project.settings.layers;
  const showDimensions = project.settings.dimensions || !interactive;
  const wallList = project.structure.filter((object) =>
    object.type === 'wall'
  );
  let fills = '',
    structure = '',
    utilities = '',
    shapes = '',
    labels = '',
    dims = '';
  if (visibility.structure) {
    const openings = project.structure.filter(opening);
    const byWall = new Map();
    for (const cut of openings) {
      if (!byWall.has(cut.wallId)) byWall.set(cut.wallId, []);
      byWall.get(cut.wallId).push(cut);
    }
    for (const cuts of byWall.values()) {
      cuts.sort((a, b) =>
        (a.offset - a.width / 2) - (b.offset - b.width / 2)
      );
    }
    for (const room of rooms()) {
      fills += `<path d="${
        polygonPath(room.polygon) + room.holes.map(polygonPath).join('')
      }" fill-rule="evenodd" class="room-floor ${
        room.id % 2 ? 'alt' : ''
      } ${interactive && selectedRoom === room.id ? 'chosen' : ''}" ${
        interactive ? `data-room="${room.id}"` : ''
      }/>`;
      labels += textAt(
        room.anchor.x,
        room.anchor.y - 2,
        room.name.toLocaleUpperCase('de-DE'),
        'room-title',
      ) +
        textAt(
          room.anchor.x,
          room.anchor.y + 17,
          areaLabel(room.area),
          'room-area',
        );
    }
    for (const object of wallList) {
      structure += wallShape(
        object,
        byWall.get(object.id) || [],
        interactive,
      );
      if (showDimensions) {
        dims += dimension(
          object,
          wallEnd(object),
          (object.dimensionFlipped ? 1 : -1) * (object.depth / 2 + 25),
          dimensionLength(object.width),
        );
      }
    }
    for (const [index, object] of wallList.entries()) {
      if (object.depth === null) continue;
      // Join endpoint pairs with a bounded miter in either drawing order.
      for (
        const [end, u] of [[object, mul(axis(object.rotation), -1)], [
          wallEnd(object),
          axis(object.rotation),
        ]]
      ) {
        const joins = [];
        for (const wall of wallList.slice(index + 1)) {
          if (wall.depth === null) continue;
          if (distance(end, wall) < .02) {
            joins.push([wall, axis(wall.rotation)]);
          } else if (distance(end, wallEnd(wall)) < .02) {
            joins.push([wall, mul(axis(wall.rotation), -1)]);
          }
        }
        for (const [wall, v] of joins) {
          const turn = cross(u, v);
          if (Math.abs(turn) < .0001) continue;
          const side = -Math.sign(turn);
          const a = add(end, mul(normal(u), side * object.depth / 2));
          const b = add(end, mul(normal(v), side * wall.depth / 2));
          const m = add(a, mul(u, cross(sub(b, a), v) / turn));
          const points =
            distance(end, m) <= Math.max(object.depth, wall.depth) * 4
              ? [end, a, m, b]
              : [end, a, b];
          structure += `<path class="wall" d="${polygonPath(points)}"${
            objectAttrs(object, interactive)
          }/>`;
        }
      }
    }
    for (const object of openings) {
      structure += openingShape(object, interactive);
      if (showDimensions) {
        const u = axis(object.rotation);
        dims += dimension(
          add(object, mul(u, -object.width / 2)),
          add(object, mul(u, object.width / 2)),
          object.depth / 2 + 12,
          dimensionLength(object.width),
        );
      }
    }
  }
  if (visibility.utilities) {
    for (const object of project.utilities) {
      utilities += utilityShape(object, interactive);
    }
  }
  if (visibility.shapes) {
    for (const object of layout().objects) {
      shapes += formShape(object, interactive);
      if (object.width >= 55 && object.depth >= 35) {
        const y = 0;
        const textWidth = Math.max(15, object.width - 10);
        const title = displayName(object);
        const fit = title.length * 6 > textWidth
          ? `textLength="${textWidth}" lengthAdjust="spacingAndGlyphs"`
          : '';
        const dimsText = `${format(object.width, 3)} × ${
          format(object.depth, 3)
        } cm`;
        const sizeFit = dimsText.length * 5 > textWidth
          ? `textLength="${textWidth}" lengthAdjust="spacingAndGlyphs"`
          : '';
        labels += `<g transform="${
          transform(
            object.x,
            object.y,
            object.rotation + labelRotation(object.rotation),
          )
        }">` +
          textAt(
            0,
            y + (showDimensions ? -2 : 4),
            title,
            'shape-title',
            fit,
          ) +
          (showDimensions
            ? textAt(0, y + 11, dimsText, 'shape-size', sizeFit)
            : '') +
          '</g>';
      }
    }
  }
  if (measurement) {
    dims += dimension(
      measurement.a,
      measurement.b,
      0,
      dimensionLength(distance(measurement.a, measurement.b)),
      'measure',
    );
  }
  return `${fills}${structure}${utilities}${shapes}
    <g class="dimensions">${dims}</g><g class="labels">${labels}</g>`;
}

function selectionMarkup() {
  const current = getObject(selected);
  if (!current || !layerVisible(current.type)) return '';
  const group = selectedShapes();
  return group.length > 1
    ? group.map((object) => selectionShape(object, false)).join('')
    : selectionShape(current, !multiple);
}

function renderCanvas() {
  const { x, y, zoom } = viewport;
  let grid = project.settings.grid;
  while (grid * zoom < 8) grid *= 5;
  canvas.innerHTML = `<style>${sceneStyle}</style>
    <defs>
      <pattern id="grid-minor" width="${grid}" height="${grid}"
        patternUnits="userSpaceOnUse">
        <path d="M${grid} 0H0V${grid}" fill="none" stroke="#ddd"
          stroke-width="${
    .48 / zoom
  }" opacity=".68"/></pattern>
    <pattern id="grid-major" width="${grid * 5}" height="${
    grid * 5
  }" patternUnits="userSpaceOnUse">
      <rect width="100%" height="100%" fill="url(#grid-minor)"/>
      <path d="M${
    grid * 5
  } 0H0V${grid * 5}" fill="none" stroke="#c9c9c9" stroke-width="${
    .7 / zoom
  }"/></pattern></defs>
    <g transform="translate(${x} ${y}) scale(${zoom})"><rect x="${
    -x / zoom
  }" y="${-y / zoom}" width="${canvas.clientWidth / zoom + 1}" height="${
    canvas.clientHeight / zoom + 1
  }" fill="url(#grid-major)"/>
    ${scene(true)}${preview()}${marqueePreview()}
    <g id="canvas-selection">${selectionMarkup()}</g></g>`;
  $('zoom-level').textContent = `${
    format(zoom / viewport.fitZoom * 100, 0)
  } %`;
  const target = 82 / zoom;
  const decade = 10 ** Math.floor(Math.log10(target));
  const size = ([1, 2, 5].filter((n) => n * decade <= target).pop() || 1) *
    decade;
  $('scale').innerHTML = `${lengthLabel(size)}<div style="width:${
    size * zoom
  }px"></div>`;
}
function marqueePreview() {
  if (gesture?.mode !== 'marquee' || !gesture.moved) return '';
  const { left, top, right, bottom } = selectionRect(
    gesture.origin, gesture.end,
  );
  return rect(left, top, right - left, bottom - top, 'marquee');
}
function preview() {
  if (!pointer || !start || !['wall', 'measure'].includes(tool)) return '';
  const end = tool === 'wall'
    ? wallPoint(pointer, constrainWall)
    : snapPoint(pointer, true);
  if (tool === 'measure') {
    return dimension(
      start,
      end,
      0,
      dimensionLength(distance(start, end)),
      'measure',
    );
  }
  let depth;
  try { depth = drawingDepth(); }
  catch { return ''; }
  const [a, b] = wallSpan(start, end, depth);
  return `<path class="preview" stroke-width="${depth ?? 2}"
    d="M${a.x} ${a.y} L${b.x} ${b.y}"/>` +
    dimension(a, b, -23 - depth / 2, dimensionLength(distance(a, b)));
}
function fitPlan(b = visiblePlanBounds()) {
  const width = canvas.clientWidth || 800,
    height = canvas.clientHeight || 650;
  const zoom = Math.min(
    Math.max(100, width - 88) / (b.width + 65),
    Math.max(100, height - 110) / (b.height + 65),
    3,
  );
  Object.assign(viewport, {
    fitZoom: zoom,
    zoom,
    x: width / 2 - (b.x + b.width / 2) * zoom,
    y: height / 2 - (b.y + b.height / 2) * zoom,
  });
  renderCanvas();
}
function zoomAt(
  factor,
  x = canvas.clientWidth / 2,
  y = canvas.clientHeight / 2,
) {
  const old = viewport.zoom;
  const zoom = clamp(
    old * factor,
    viewport.fitZoom * .15,
    viewport.fitZoom * 12,
  );
  viewport.x = x - (x - viewport.x) * zoom / old;
  viewport.y = y - (y - viewport.y) * zoom / old;
  viewport.zoom = zoom;
  renderCanvas();
}
