'use strict';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const normAngle = (angle) =>
  angle % 360 < 0 ? angle % 360 + 360 : angle % 360;
const round = (value) => Math.round(value * 1000) / 1000;
const xy = (x, y) => ({ x, y });
const add = (a, b) => xy(a.x + b.x, a.y + b.y);
const sub = (a, b) => xy(a.x - b.x, a.y - b.y);
const mul = (a, f) => xy(a.x * f, a.y * f);
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const axis = (angle) =>
  xy(Math.cos(angle * Math.PI / 180), Math.sin(angle * Math.PI / 180));
const normal = (p) => xy(-p.y, p.x);
const centerAt = (object, offset) =>
  add(object, mul(axis(object.rotation), offset));
const wallEnd = (wall) => centerAt(wall, wall.width);
// Intersect the other wall's footprint with the host's centerline.
function wallJunctionSpan(host, wall) {
  const direction = axis(host.rotation);
  const lateral = normal(direction);
  const width = (wall.depth ?? 0) / 2;
  const side = mul(normal(axis(wall.rotation)), width);
  const end = wallEnd(wall);
  const corners = [
    add(wall, side), add(end, side), sub(end, side), sub(wall, side),
  ];
  const offsets = [];
  for (let i = 0; i < corners.length; i++) {
    const a = sub(corners[i], host);
    const b = sub(corners[(i + 1) % corners.length], host);
    const y = dot(a, lateral), next = dot(b, lateral);
    if (Math.abs(y) < 1e-8) offsets.push(dot(a, direction));
    if (y * next < 0) {
      const point = add(a, mul(sub(b, a), y / (y - next)));
      offsets.push(dot(point, direction));
    }
  }
  return offsets.length ? [Math.min(...offsets), Math.max(...offsets)]
    : null;
}

function openingJunctions(structure, walls) {
  const conflicts = new Map();
  for (const cut of structure.filter(opening)) {
    const host = walls.get(cut.wallId);
    const start = cut.offset - cut.width / 2;
    const end = cut.offset + cut.width / 2;
    for (const wall of walls.values()) {
      if (wall === host) continue;
      const span = wallJunctionSpan(host, wall);
      if (!span) continue;
      const [left, right] = span;
      const amount = right - left < 1e-8
        ? Math.min(left - start, end - left)
        : Math.min(right, end) - Math.max(left, start);
      if (amount > 0.00001) {
        conflicts.set(JSON.stringify([cut.id, host.id, wall.id]), amount);
      }
    }
  }
  return conflicts;
}

let roomCache = { key: null, rooms: [] };
// Room geometry comes from wall centerlines. Intersections split edges when
// the user drew a single long wall across several rooms.
function signedArea(points) {
  return points.reduce(
    (sum, p, i) => sum + cross(p, points[(i + 1) % points.length]),
    0,
  ) / 2;
}
function inside(p, polygon) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if (
      (a.y > p.y) !== (b.y > p.y) &&
      p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x
    ) result = !result;
  }
  return result;
}
function centroid(points) {
  const total = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return add(sum, mul(add(p, q), cross(p, q)));
  }, xy(0, 0));
  return mul(total, 1 / (6 * signedArea(points)));
}
function offsetCorners(face) {
  return face.map((edge, i) => {
    const previous = face[(i + face.length - 1) % face.length];
    const u = previous.vector, v = edge.vector;
    const a = add(edge.from, mul(normal(u), previous.depth / 2));
    const b = add(edge.from, mul(normal(v), edge.depth / 2));
    const denominator = cross(u, v);
    // Collinear wall segments of different thickness meet at a step.
    if (Math.abs(denominator) < 1e-8) {
      return distance(a, b) < 1e-8 ? [a] : [a, b];
    }
    return [add(a, mul(u, cross(sub(b, a), v) / denominator))];
  });
}
function computeRooms(walls, labels) {
  const segments = walls.map((wall) => ({
    wall,
    start: wall,
    end: wallEnd(wall),
    v: axis(wall.rotation),
    cuts: [0, wall.width],
  }));
  const tolerance = 0.02;
  // Extend only the room graph to the centerline when an end touches
  // a thick wall. The actual wall lengths and opening offsets stay fixed.
  function reaches(item, t, other) {
    if (t >= -tolerance && t <= item.wall.width + tolerance) return true;
    if (!other.wall.depth) return false;
    const end = t < 0 ? item.start : item.end;
    const delta = sub(end, other.start);
    const along = dot(delta, other.v);
    return along >= -tolerance && along <= other.wall.width + tolerance &&
      Math.abs(cross(delta, other.v)) <= other.wall.depth / 2 + tolerance;
  }
  const cut = (item, t) => {
    if (t >= -tolerance && t <= item.wall.width + tolerance) {
      item.cuts.push(clamp(t, 0, item.wall.width));
    }
  };
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    for (const b of segments.slice(i + 1)) {
      const delta = sub(b.start, a.start), denominator = cross(a.v, b.v);
      if (Math.abs(denominator) < 1e-8) {
        if (Math.abs(cross(delta, a.v)) > tolerance) continue;
        cut(a, dot(delta, a.v));
        cut(a, dot(sub(b.end, a.start), a.v));
        cut(b, dot(mul(delta, -1), b.v));
        cut(b, dot(sub(a.end, b.start), b.v));
      } else {
        const t = cross(delta, b.v) / denominator,
          u = cross(delta, a.v) / denominator;
        if (reaches(a, t, b) && reaches(b, u, a)) {
          a.cuts.push(t);
          b.cuts.push(u);
        }
      }
    }
  }
  const vertices = new Map(), bins = new Map();
  function findVertex(p) {
    const bx = Math.floor(p.x / tolerance),
      by = Math.floor(p.y / tolerance);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const nearby = bins.get(`${bx + dx},${by + dy}`) || [];
        const match = nearby.find((vertex) =>
          distance(vertex, p) <= tolerance
        );
        if (match) return match;
      }
    }
    const key = `${bx},${by}`;
    const vertex = { ...p, id: vertices.size, edges: [] };
    vertices.set(vertex.id, vertex);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(vertex);
    return vertex;
  }
  for (const segment of segments) {
    segment.cuts.sort((a, b) => a - b);
    for (let i = 1; i < segment.cuts.length; i++) {
      if (segment.cuts[i] - segment.cuts[i - 1] < 1e-7) continue;
      const from = findVertex(
        add(segment.start, mul(segment.v, segment.cuts[i - 1])),
      );
      const to = findVertex(
        add(segment.start, mul(segment.v, segment.cuts[i])),
      );
      if (from === to) continue;
      const duplicate = from.edges.find((edge) => edge.to === to);
      if (duplicate) {
        duplicate.depth = duplicate.reverse.depth = Math.max(
          duplicate.depth,
          segment.wall.depth,
        );
        continue;
      }
      const vector = mul(sub(to, from), 1 / distance(from, to));
      const edge = { from, to, vector, depth: segment.wall.depth ?? 0 };
      const reverse = {
        from: to,
        to: from,
        vector: mul(vector, -1),
        depth: edge.depth,
        reverse: edge,
      };
      edge.reverse = reverse;
      from.edges.push(edge);
      to.edges.push(reverse);
    }
  }
  // An edge with no alternate route cannot bound a room.
  let visit = 0;
  function markBridges(vertex, parent) {
    vertex.discovery = vertex.low = ++visit;
    for (const edge of vertex.edges) {
      if (edge.to === parent) continue;
      if (!edge.to.discovery) {
        markBridges(edge.to, vertex);
        vertex.low = Math.min(vertex.low, edge.to.low);
        if (edge.to.low > vertex.discovery) {
          edge.bridge = edge.reverse.bridge = true;
        }
      } else {
        vertex.low = Math.min(vertex.low, edge.to.discovery);
      }
    }
  }
  for (const v of vertices.values()) if (!v.discovery) markBridges(v, null);
  for (const v of vertices.values()) {
    v.edges = v.edges.filter((edge) => !edge.bridge);
    v.edges.sort((a, b) =>
      Math.atan2(a.vector.y, a.vector.x) -
      Math.atan2(b.vector.y, b.vector.x)
    );
  }
  const faces = [], exteriors = [];
  for (const v of vertices.values()) {
    for (const first of v.edges) {
      if (first.visited) continue;
      const face = [];
      let edge = first;
      while (!edge.visited) {
        edge.visited = true;
        face.push(edge);
        const next = edge.to.edges;
        edge = next[
          (next.indexOf(edge.reverse) + next.length - 1) % next.length
        ];
      }
      const outline = face.map((item) => item.from);
      const centerlineArea = signedArea(outline);
      if (Math.abs(centerlineArea) <= 0.01) continue;
      // A wall ending inside another wall leaves a vertex between its
      // physical end and the centerline junction. Offset each straight run
      // as a whole so that this hidden stub cannot reverse on its own.
      const boundary = face.filter((edge, i) => {
        const previous = face[(i + face.length - 1) % face.length];
        return previous.depth !== edge.depth ||
          distance(previous.vector, edge.vector) > 1e-8;
      });
      const corners = offsetCorners(boundary);
      const polygon = corners.flat();
      if (centerlineArea < 0) {
        // The outside walk encloses the group and its shared walls.
        exteriors.push({ outline, polygon: polygon.reverse() });
        continue;
      }
      const area = signedArea(polygon);
      const reversedEdge = boundary.some((edge, i) => {
        const start = corners[i].at(-1),
          end = corners[(i + 1) % boundary.length][0];
        return dot(sub(end, start), edge.vector) < -0.01;
      });
      if (area <= 0.01 || reversedEdge) continue;
      faces.push({ polygon, area, id: faces.length, holes: [] });
    }
  }
  for (const exterior of exteriors) {
    const parent = faces.filter((face) =>
      exterior.outline.every((p) =>
        inside(p, face.polygon)
      )
    )
      .sort((a, b) => a.area - b.area)[0];
    if (parent) parent.holes.push(exterior.polygon);
  }
  return faces.map((face, index) => {
    const { holes } = face;
    const contains = (p) =>
      inside(p, face.polygon) && !holes.some((hole) => inside(p, hole));
    const center = centroid(face.polygon);
    const labelIndex = labels.findIndex(contains);
    let anchor = labels[labelIndex] || center;
    if (!contains(anchor)) {
      const b = bounds(face.polygon);
      const candidates = [];
      for (let row = 1; row <= 12; row++) {
        for (let col = 1; col <= 12; col++) {
          const p = xy(b.x + b.width * col / 13, b.y + b.height * row / 13);
          if (contains(p)) candidates.push(p);
        }
      }
      anchor = candidates.sort((a, b) =>
        distance(a, center) - distance(b, center)
      )[0] || face.polygon[0];
    }
    return {
      ...face,
      holes,
      contains,
      anchor,
      labelIndex,
      name: labels[labelIndex]?.name || `Raum ${index + 1}`,
      area: Math.max(
        0,
        face.area -
          holes.reduce((total, hole) => total + signedArea(hole), 0),
      ),
    };
  });
}
function rooms() {
  const walls = project.structure.filter((item) => item.type === 'wall');
  const key = JSON.stringify([walls, project.roomLabels]);
  if (key !== roomCache.key) {
    roomCache = { key, rooms: computeRooms(walls, project.roomLabels) };
  }
  return roomCache.rooms;
}
function bounds(points) {
  if (!points.length) return { x: 0, y: 0, width: 900, height: 650 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1),
  };
}
function objectPoints(object) {
  if (object.type === 'connection') return [object];
  const u = axis(object.rotation), v = normal(u);
  const left = object.type === 'wall' ? 0 : -object.width / 2;
  const right = object.type === 'wall' ? object.width : object.width / 2;
  const ys = [-object.depth / 2, object.depth / 2];
  if (object.type === 'door') ys.push(object.swing * object.width);
  const points = [];
  for (const x of [left, right]) {
    for (const y of ys) {
      points.push(add(object, add(mul(u, x), mul(v, y))));
    }
  }
  return points;
}
function visiblePlanBounds() {
  const points = currentObjects()
    .filter((object) => project.settings.layers[layerOf(object.type)])
    .flatMap(objectPoints);
  if (measurement) points.push(measurement.a, measurement.b);
  return bounds(points);
}

function projectOnWall(point, wall) {
  return clamp(dot(sub(point, wall), axis(wall.rotation)), 0, wall.width);
}

