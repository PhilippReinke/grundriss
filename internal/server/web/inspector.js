'use strict';

let shapeChoicesMarkup;
function renderShapePicker() {
  $('multi-select').setAttribute('aria-pressed', multiple);
  $('multi-select').classList.toggle('active', multiple);
  $('shape-picker').hidden = !multiple;
  if (!multiple) return;
  const list = $('shape-choices');
  const shapes = project.settings.layers.shapes ? layout().objects : [];
  const markup = shapes.map((object, index) =>
    `<label><input type="checkbox"
      data-shape-id="${idAttribute(object.id)}">
      ${index + 1}. ${escapeText(displayName(object))}</label>`
  ).join('');
  if (shapeChoicesMarkup !== markup) {
    shapeChoicesMarkup = markup;
    list.innerHTML = markup || '<span>Keine sichtbaren Formen</span>';
  }
  const ids = new Set(selectedShapes().map((object) => object.id));
  for (const input of list.querySelectorAll('input[data-shape-id]')) {
    input.checked = ids.has(readId(input.dataset.shapeId));
  }
  $('duplicate-selection').disabled = ids.size === 0;
}

const numberInput = (
  key,
  label,
  value,
  readOnly = false,
  optional = false,
) =>
  `<label>${label}<input name="${key}" inputmode="decimal" value="${
    String(value ?? '').replace('.', ',')
  }" ${readOnly ? 'readonly' : ''} ${
    optional ? 'placeholder="Unbekannt"' : 'required'
  }></label>`;
function parseNumber(value) {
  const text = String(value).trim();
  const number = Number(text.replace(',', '.'));
  const decimal = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:e[+-]?\d+)?$/i;
  if (!decimal.test(text) || !Number.isFinite(number)) {
    throw new Error('Gib eine gültige Zahl ein, zum Beispiel 120,5.');
  }
  return number;
}
const optionalNumber = (value) =>
  String(value).trim() ? parseNumber(value) : null;
const options = (values, selected) =>
  Object.entries(values).map(([key, label]) =>
    `<option value="${key}" ${
      key === selected ? 'selected' : ''
    }>${label}</option>`
  ).join('');
function inspector() {
  const node = $('inspector');
  const object = getObject(selected);
  const title =
    `<h2 class="section-title"
      style="font-size:10px;letter-spacing:1.55px;color:var(--muted)"
    >Eigenschaften</h2>`;
  const shapes = selectedShapes();
  const duplicate = `<button type="button" id="duplicate-shapes"
    title="Duplizieren (Strg oder ⌘ + D)">Duplizieren</button>`;
  if (shapes.length > 1) {
    node.innerHTML = title + `<h2>${shapes.length} Formen</h2>
      <p class="hint">Ziehe eine ausgewählte Form, um alle
        zu verschieben.</p>
      <div class="prop-actions">${duplicate}
        <button type="button" id="delete-object">Löschen</button>
      </div>`;
    $('duplicate-shapes').onclick = duplicateShapes;
    $('delete-object').onclick = deleteSelected;
    return;
  }
  if (object && layerVisible(object.type)) {
    const isOpening = opening(object), isWall = object.type === 'wall';
    const isConnection = object.type === 'connection';
    node.innerHTML = title +
      `<h2>${
        escapeText(displayName(object))
      }</h2><form id="object-form" novalidate><div class="prop-grid">
      <label class="wide">Name
        <input name="name" maxlength="100" placeholder="${
        names[object.type]
      }" value="${escapeText(object.name || '')}"></label>
      ${numberInput('x', 'X (cm)', object.x, isOpening)}${
        numberInput('y', 'Y (cm)', object.y, isOpening)
      }
      ${
        !isConnection ? numberInput(
          'width',
          isWall ? 'Länge (cm)' : 'Breite (cm)',
          object.width,
        ) + numberInput(
          'depth',
          isWall ? 'Stärke (cm)' : 'Tiefe (cm)',
          object.depth,
          isOpening,
          isWall || isOpening,
        ) : ''
      }
      ${
        isWall || isOpening
          ? numberInput('height', 'Höhe (cm)', object.height, false, true)
          : ''
      }
      ${object.type === 'window'
        ? numberInput(
          'sillHeight', 'Brüstungshöhe (cm)', object.sillHeight,
          false, true,
        )
        : ''}
      ${
        object.type === 'shape'
          ? `<label class="wide">Form<select name="shape">${
            options(formTypes, object.shape)
          }</select></label>`
          : ''
      }
      ${
        isConnection
          ? `<label class="wide">Anschlusstyp<select name="kind">${
            options(connectionTypes, object.kind)
          }</select></label>
        ${numberInput(
          'mountingHeight', 'Montagehöhe (cm)', object.mountingHeight,
          false, true,
        )}`
          : ''
      }
      ${numberInput('rotation', 'Winkel (°)', object.rotation, isOpening)}
      ${
        isOpening
          ? numberInput(
            'edgeDistance',
            'Wandstart bis Öffnungskante (cm)',
            Number((object.offset - object.width / 2).toPrecision(15)),
          ) : ''
      }
      ${object.type === 'door' ? `
        <label>Anschlag<select name="hinge"><option value="start" ${
              object.hinge === 'start' ? 'selected' : ''
            }>Zum Wandstart</option><option value="end" ${
              object.hinge === 'end' ? 'selected' : ''
            }>Zum Wandende</option></select></label>
        <label>Öffnungsseite<select name="swing"><option value="1" ${
              object.swing === 1 ? 'selected' : ''
            }>Rechts zur Wandrichtung</option><option value="-1" ${
              object.swing === -1 ? 'selected' : ''
            }>Links zur Wandrichtung</option></select></label>`
          : ''
      }
      </div>
      <div class="prop-actions${isWall ? ' wall-actions' : ''}">
        <button type="submit" class="primary">Übernehmen</button>
        ${isWall ? `<button type="button" id="flip-dimension"
          title="Maßlinie auf die andere Seite legen"
          aria-label="Maßlinie spiegeln"
          aria-pressed="${!!object.dimensionFlipped}">${icon('flipDimension')}</button>` : ''}
        ${isOpening
          ? '<button type="button" id="select-host">Wand auswählen</button>'
          : ''}
        ${object.type === 'shape' ? duplicate : ''}
      ${
        !isOpening
          ? `<button type="button" id="rotate-object"
            title="Um 90° drehen" aria-label="Um 90° drehen">${
            icon('rotate')
          }</button>`
          : ''
      }
      <button type="button" id="delete-object" class="danger"
         title="Objekt löschen" aria-label="Objekt löschen">${
        icon('trash')
      }</button></div></form>` +
      (isWall
        ? '<p class="hint">Ziehe einen Endpunkt, um die Länge zu ändern. X und Y bezeichnen den Wandstart. ' +
          'Bei unbekannter Stärke entspricht die Linie ' +
          'der gemessenen Innenkante.</p>'
        : isOpening
        ? '<p class="hint">Der Abstand zählt vom Wandstart bis zur ersten ' +
          'Kante der Öffnung. X und Y bezeichnen die Mitte der Öffnung.</p>'
        : '<p class="hint">X und Y bezeichnen die Mitte des Objekts.</p>');
    $('object-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      edit(() => {
        const name = String(fields.get('name')).trim();
        if (name) object.name = name;
        else delete object.name;
        if (!isConnection) object.width = parseNumber(fields.get('width'));
        if (isOpening) {
          const wall = getObject(object.wallId);
          object.offset = parseNumber(fields.get('edgeDistance')) +
            object.width / 2;
          if (object.type === 'door') {
            object.hinge = fields.get('hinge');
            object.swing = Number(fields.get('swing'));
          }
          object.height = optionalNumber(fields.get('height'));
          if (object.type === 'window') {
            object.sillHeight = optionalNumber(fields.get('sillHeight'));
          }
          syncOpening(object, wall);
        } else {
          object.x = parseNumber(fields.get('x'));
          object.y = parseNumber(fields.get('y'));
          if (!isConnection) {
            object.depth = isWall
              ? optionalNumber(fields.get('depth'))
              : parseNumber(fields.get('depth'));
          }
          object.rotation = normAngle(parseNumber(fields.get('rotation')));
          if (isWall) {
            object.height = optionalNumber(fields.get('height'));
            syncWall(object);
          }
          if (object.type === 'shape') object.shape = fields.get('shape');
          if (isConnection) {
            object.kind = fields.get('kind');
            object.mountingHeight = optionalNumber(
              fields.get('mountingHeight'),
            );
          }
        }
      });
    });
    if (isWall) $('flip-dimension').onclick = () =>
      edit(() => {
        object.dimensionFlipped = !object.dimensionFlipped;
      });
    $('rotate-object')?.addEventListener('click', () =>
      edit(() => {
        object.rotation = normAngle(object.rotation + 90);
        if (isWall) syncWall(object);
      }));
    $('delete-object').addEventListener('click', deleteSelected);
    $('duplicate-shapes')?.addEventListener('click', duplicateShapes);
    $('select-host')?.addEventListener('click', () => {
      selectObject(object.wallId);
      refresh();
    });
    return;
  }
  const visibleRooms = project.settings.layers.structure ? rooms() : [];
  const room = visibleRooms.find((item) => item.id === selectedRoom);
  if (room) {
    node.innerHTML = title +
      `<h2>${escapeText(room.name)}</h2><p class="subtle">Innenfläche ${
        areaLabel(room.area)
      }</p>
      <form id="room-form" novalidate>
        <div class="prop-grid"><label class="wide">Raumname
          <input name="name" maxlength="100" required value="${
        escapeText(room.name)
      }"></label></div>
      <div class="prop-actions">
        <button type="submit" class="primary">Übernehmen</button>
        <button type="button" id="close-room">Übersicht</button>
      </div></form>`;
    $('room-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const name = String(new FormData(event.currentTarget).get('name'))
        .trim();
      edit(() => {
        if (room.labelIndex >= 0) {
          project.roomLabels[room.labelIndex].name = name;
        } else {project.roomLabels.push({
            ...roundPoint(room.anchor),
            name,
          });}
      });
    });
    $('close-room').onclick = () => {
      selectedRoom = null;
      refresh();
    };
    return;
  }
  node.innerHTML =
    `<h2 class="section-title">Übersicht</h2>
      <h2>Raumübersicht</h2><div class="summary">
    <div class="stat"><strong>${
      areaLabel(visibleRooms.reduce((area, room) => area + room.area, 0))
    }</strong><span>Innenfläche</span></div>
    <div class="stat"><strong>${
      format(visibleRooms.length, 0)
    }</strong><span>${
      visibleRooms.length === 1 ? 'Raum' : 'Räume'
    }</span></div></div>
    ${
      visibleRooms.map((room) =>
        `<button class="room-row" data-room-row="${room.id}"><span>${
          escapeText(room.name)
        }</span><strong>${areaLabel(room.area)}</strong></button>`
      ).join('')
    }
    <p class="hint">${
      visibleRooms.length
        ? 'Wähle ein Objekt im Plan, um seine Maße zu bearbeiten.'
        : 'Geschlossene Wandzüge werden als Räume erkannt.'
    }</p>`;
  node.querySelectorAll('[data-room-row]').forEach((button) =>
    button.onclick = () => {
      selectObject();
      selectedRoom = Number(button.dataset.roomRow);
      refresh();
    }
  );
}
function refresh() {
  $('project-name').textContent = project.name;
  document.title = project.name + ' · Grundriss';
  $('layouts').innerHTML = project.layouts.map((item) =>
    `<option value="${idAttribute(item.id)}" ${
      item.id === project.activeLayoutId ? 'selected' : ''
    }>${escapeText(item.name)}</option>`
  ).join('');
  $('delete-layout').disabled = project.layouts.length === 1;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  $('layers').innerHTML = Object.entries(layers).map(
    ([key, [label, color]]) => {
      const visible = project.settings.layers[key];
      const action = `${label} ${visible ? 'ausblenden' : 'einblenden'}`;
      return `<div class="layer-row">
      <span><i class="dot" style="background:${color}"></i>${label}</span>
      <button data-layer="${key}" title="${action}" aria-label="${action}"
        aria-pressed="${visible}">${
        icon(visible ? 'eye' : 'eyeOff')
      }</button></div>`;
    },
  ).join('');
  $('layers').querySelectorAll('[data-layer]').forEach((button) =>
    button.onclick = () => {
      const layer = button.dataset.layer;
      edit(() => {
        project.settings.layers[layer] = !project.settings.layers[layer];
        if (selected && layerOf(getObject(selected)?.type) === layer) {
          selectObject();
        }
        if (layer === 'structure') selectedRoom = null;
      });
    }
  );
  const { snap, dimensions, grid } = project.settings;
  $('view-settings').innerHTML =
    `<h2 class="section-title">Zeichenhilfen</h2><div class="prop-grid">
    <label class="wide"><span><input id="snap" type="checkbox" ${
      snap ? 'checked' : ''
    }> Am Raster einrasten</span></label>
    <label class="wide"><span><input id="dimensions" type="checkbox" ${
      dimensions ? 'checked' : ''
    }> Maße anzeigen</span></label>
    ${numberInput('grid', 'Rasterweite (cm)', grid)}</div>`;
  $('snap').onchange = (event) =>
    edit(() => {
      project.settings.snap = event.target.checked;
    });
  $('dimensions').onchange = (event) =>
    edit(() => {
      project.settings.dimensions = event.target.checked;
    });
  $('view-settings').querySelector('[name=grid]').onchange = (event) =>
    edit(() => {
      project.settings.grid = parseNumber(event.target.value);
    });
  refreshTools();
  inspector();
  renderCanvas();
}
function addLayout(duplicate) {
  const origin = layout();
  askAction(
    duplicate ? 'Variante kopieren' : 'Leere Variante',
    'Wände und Installationen gelten für alle Varianten.',
    (name) => {
      edit(() => {
        const item = {
          id: newId(),
          name,
          objects: duplicate
            ? origin.objects.map((object) => ({ ...object, id: newId() }))
            : [],
        };
        project.layouts.push(item);
        project.activeLayoutId = item.id;
        selectObject();
        selectedRoom = null;
      });
    },
    duplicate ? `${origin.name.slice(0, 90)} – Kopie` : 'Neue Variante',
    'Anlegen',
  );
}
$('layouts').onchange = (event) =>
  edit(() => {
    project.activeLayoutId = readId(event.target.value || undefined);
    selectObject();
    selectedRoom = null;
  });
$('add-layout').onclick = () => addLayout(true);
$('empty-layout').onclick = () => addLayout(false);
$('rename-layout').onclick = () =>
  askAction(
    'Variante umbenennen',
    '',
    (name) =>
      edit(() => {
        layout().name = name;
      }),
    layout().name,
    'Umbenennen',
  );
$('delete-layout').onclick = () =>
  askAction(
    'Variante löschen',
    `„${layout().name}“ und ihre Formen werden gelöscht.`,
    () =>
      edit(() => {
        project.layouts = project.layouts.filter((item) =>
          item !== layout()
        );
        project.activeLayoutId = project.layouts[0].id;
        selectObject();
        selectedRoom = null;
      }),
    null,
    'Löschen',
  );
$('rename-project').onclick = () =>
  askAction(
    'Projekt umbenennen',
    '',
    (name) =>
      edit(() => {
        project.name = name;
      }),
    project.name,
    'Umbenennen',
  );
$('new-project').onclick = () =>
  askAction(
    'Leerer Grundriss',
    'Der aktuelle Entwurf wird durch einen leeren Grundriss ersetzt.',
    (name) => loadProject(emptyProject(name)),
    'Neue Wohnung',
    'Anlegen',
  );
