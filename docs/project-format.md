# Project format

[project.schema.json](../internal/server/web/project.schema.json) describes the
version 3 document. The application serves it at `/project.schema.json`. All
linear measurements are in centimeters. Imports of versions 1 and 2 are
converted to version 3, dropping the old connection width and depth. Version 1
furniture becomes named rectangular shapes, legacy utilities become typed
connections, and legacy walls receive an unknown height.

| Field | Contents |
| --- | --- |
| `structure` | Shared walls, doors and windows |
| `utilities` | Typed connections with optional icons |
| `roomLabels` | Optional `{x, y, name}` anchors inside rooms |
| `layouts` | Variants with an `id`, a `name` and an `objects` array of shapes |
| `activeLayoutId` | Variant ID shown on load |
| `settings` | Grid, snapping, dimensions and layer visibility |

Every drawable object has an `id`, `type`, `x`, `y`, `rotation` and an
optional `name`. Structure and shapes also have `width` and `depth`.
IDs are unique across all objects and
layouts, including inactive layouts. Positive X points right and positive Y
points down. Rotations increase clockwise from 0 to less than 360 degrees.

- A wall starts at `x/y`. Its `width` represents length along the wall line.
  Optional `dimensionFlipped: true` puts its dimension line on the opposite side.
  With a numeric `depth`, the line is the wall axis and thickness is centered on
  it. With `depth: null`, the line represents the measured inner boundary and
  has no offset in the room-area calculation. Wall `height` is a positive number
  or `null`. It is stored as data for downstream use.
- Doors and windows use the midpoint of the opening. `wallId` references the
  wall and `offset` is the distance from its start to the opening midpoint.
  The properties panel shows the distance to the first edge of the opening,
  calculated as `offset - width / 2`. The width must fit inside
  the wall without crossing another opening on that wall or a wall junction.
  Optional `height` is the opening height. Windows can also specify
  `sillHeight`, measured from the floor to the bottom of the opening. The
  opening must fit within a known wall height. Copy `rotation` and `depth`
  from the wall, including `depth: null` for unknown thickness. Set
  `x/y` to the wall's start plus `offset` along its direction, within 0.02 cm.
  `hinge` is `start` or `end`. `swing: 1` opens toward local positive Y and
  `swing: -1` opens toward local negative Y.
- Shapes use `type: "shape"` and `shape: "rectangle"` or `shape: "ellipse"`.
  Positions are footprint centers. Width and depth follow the rotated local
  axes.
- Connections use `type: "connection"` and `kind: "generic"`, `"outlet"`,
  `"plumbing"` or `"radiator"`. The marker is centered at `x/y`. Its drawn
  size is a visual aid. Optional `mountingHeight` is measured from the floor
  to the center of the connection. The connection type determines its symbol.
  The height fields are preserved in JSON. Null or absent values mean unknown.
- Room polygons are derived from closed wall lines with a connection tolerance
  of 0.02 cm. Numeric wall thickness offsets the room boundary toward the
  interior. Door and window spans remain part of the room boundary for area
  calculations. A wall segment that ends inside a room does not create a room or
  deduct its footprint.
- An SVG export uses one viewBox unit per centimeter. A PNG uses the same scene
  at up to two pixels per centimeter, capped at 4,096 pixels on the longest
  side.

To create a variant with AI, append a layout to a full exported project, give
its shapes and the layout new IDs and set `activeLayoutId` to that layout's ID.
Import the edited full JSON file to display it.

Run `go test ./...` for HTTP tests and `node --test` for project and geometry
regressions.
