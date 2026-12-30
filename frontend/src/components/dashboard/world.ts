/**
 * The dotted world map behind the boot screen.
 *
 * Continents are approximated with simplified coastline polygons (plus a
 * handful of small islands as ellipses) and rasterised onto a grid. The
 * dashboard's own map, with real coastlines, is in worldmap.ts.
 */

interface Ellipse {
  kind: 'ellipse'
  cx: number
  cy: number
  rx: number
  ry: number
  rot?: number
}

interface Polygon {
  kind: 'polygon'
  pts: [number, number][]
}

type Land = Ellipse | Polygon

// Coordinate space: 120 wide (180W..180E) by 62 tall (85N..60S).
const LAND: Land[] = [
  // North America — Alaska/Canada arctic coast, Hudson Bay notch, the US
  // outline with a Maine bump, a Florida peninsula and a Baja California jut.
  {
    kind: 'polygon',
    pts: [
      [9, 14], [9, 10], [12, 7], [18, 5], [26, 4], [33, 6], [35, 10],
      [32, 9], [30, 13], [33, 15], [29, 17], [30, 16], [29, 19], [31, 21],
      [29, 24], [26, 22], [24, 25], [20, 24], [18, 22], [15, 21], [17, 19],
      [14, 18], [10, 14],
    ],
  },
  { kind: 'ellipse', cx: 30, cy: 8, rx: 6, ry: 3 }, // arctic islands
  { kind: 'ellipse', cx: 41, cy: 10, rx: 4, ry: 5 }, // Greenland
  { kind: 'ellipse', cx: 48, cy: 7, rx: 1.4, ry: 1 }, // Iceland
  // Central America — the narrow isthmus linking north and south.
  { kind: 'polygon', pts: [[22, 26], [26, 25], [30, 27], [28, 30], [24, 29], [21, 27]] },
  // South America — wide Brazil bulge tapering to a Patagonian point.
  {
    kind: 'polygon',
    pts: [
      [30, 29], [35, 27], [41, 29], [46, 33], [45, 38], [42, 44], [38, 49],
      [35, 53], [33, 56], [31, 52], [29, 46], [28, 40], [29, 34],
    ],
  },
  // Europe — Iberia, an Italian boot, Scandinavia reaching north.
  {
    kind: 'polygon',
    pts: [
      [53, 15], [52, 12], [55, 9], [59, 6], [63, 8], [66, 11], [64, 14],
      [61, 13], [62, 17], [58, 16], [55, 17],
    ],
  },
  { kind: 'ellipse', cx: 51, cy: 12, rx: 1.5, ry: 1 }, // UK / Ireland
  // Africa — Horn of Africa jutting east, tapering to the Cape.
  {
    kind: 'polygon',
    pts: [
      [55, 20], [60, 17], [65, 18], [70, 23], [68, 27], [70, 30], [66, 34],
      [64, 38], [62, 42], [60, 45], [57, 42], [55, 37], [54, 32], [53, 26],
      [54, 22],
    ],
  },
  { kind: 'ellipse', cx: 70, cy: 40, rx: 1.6, ry: 2.2 }, // Madagascar
  // Russia / north Asia, reaching down to a Kamchatka jut.
  {
    kind: 'polygon',
    pts: [
      [66, 15], [65, 10], [70, 7], [80, 5], [92, 6], [100, 9], [97, 14],
      [93, 17], [88, 19], [80, 20], [72, 19],
    ],
  },
  // Middle East / Arabian peninsula, narrowing to a point south.
  {
    kind: 'polygon',
    pts: [[70, 20], [74, 17], [80, 18], [84, 21], [82, 25], [78, 27], [75, 24], [71, 23]],
  },
  // India / China, with the Indian subcontinent jutting down as a triangle.
  {
    kind: 'polygon',
    pts: [[80, 22], [85, 20], [90, 22], [92, 26], [89, 28], [86, 32], [83, 28], [81, 25]],
  },
  { kind: 'ellipse', cx: 99, cy: 23, rx: 1.6, ry: 1 }, // Korea
  { kind: 'ellipse', cx: 103, cy: 24, rx: 1.2, ry: 2.6, rot: 20 }, // Japan
  // Southeast Asia, the Indochina peninsula reaching toward Malaysia.
  {
    kind: 'polygon',
    pts: [[90, 28], [95, 27], [99, 29], [98, 33], [95, 35], [92, 32], [90, 30]],
  },
  { kind: 'ellipse', cx: 96, cy: 35, rx: 2, ry: 1 }, // Sumatra
  { kind: 'ellipse', cx: 100, cy: 34, rx: 2.3, ry: 1.6 }, // Borneo
  { kind: 'ellipse', cx: 104, cy: 36, rx: 1.6, ry: 1 }, // Sulawesi / Philippines belt
  { kind: 'ellipse', cx: 99, cy: 38.5, rx: 1.8, ry: 0.9 }, // Java
  // Australia, a Cape York jut up top and a flatter southern coast.
  {
    kind: 'polygon',
    pts: [
      [97, 42], [100, 39], [104, 40], [109, 42], [110, 46], [107, 49],
      [102, 49], [97, 47], [95, 44],
    ],
  },
  { kind: 'ellipse', cx: 112, cy: 50, rx: 1.3, ry: 1 }, // New Zealand
]

function insideEllipse(x: number, y: number, e: Ellipse): boolean {
  let dx = x - e.cx
  let dy = y - e.cy
  if (e.rot) {
    const a = (e.rot * Math.PI) / 180
    const rx = dx * Math.cos(a) - dy * Math.sin(a)
    const ry = dx * Math.sin(a) + dy * Math.cos(a)
    dx = rx
    dy = ry
  }
  return (dx * dx) / (e.rx * e.rx) + (dy * dy) / (e.ry * e.ry) <= 1
}

/** Standard ray-casting point-in-polygon test. */
function insidePolygon(x: number, y: number, pts: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]
    const [xj, yj] = pts[j]
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (crosses) inside = !inside
  }
  return inside
}

function inside(x: number, y: number, land: Land): boolean {
  return land.kind === 'ellipse' ? insideEllipse(x, y, land) : insidePolygon(x, y, land.pts)
}

let cache: [number, number][] | null = null

export function worldDots(step = 1.2): [number, number][] {
  if (cache) return cache
  const dots: [number, number][] = []
  for (let y = 4; y < 58; y += step) {
    for (let x = 2; x < 118; x += step) {
      if (LAND.some((land) => inside(x, y, land))) dots.push([x, y])
    }
  }
  cache = dots
  return dots
}
