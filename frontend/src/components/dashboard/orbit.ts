import type { AgentId } from '@/types/agents'

/**
 * Where everything in the Agent Network goes.
 *
 * Worked out in the panel's own pixels rather than drawn once and scaled: the
 * same panel is 140px tall on a small laptop and 560px on a 4K screen, and a
 * scaled drawing would have to be read at 6px on one of them. Text keeps its
 * size; the ring, the planet and the gaps are what give.
 */

export type Seat = Exclude<AgentId, 'paradox'>

export interface Spot {
  x: number
  y: number
  /** Which side of the badge its words go: away from the badge, never over it. */
  words: 'left' | 'right' | 'above' | 'below'
  /** The longest its words may be before they are cut short. */
  room: number
  /** How far words above or below a badge sit off its centre, to clear a neighbour. */
  shift?: number
}

export interface Orbit {
  cx: number
  cy: number
  /** The planet's radius. */
  planet: number
  rx: number
  ry: number
  tilt: number
  /** Badge radius at rest and at work. */
  rest: number
  busy: number
  home: Record<Seat, Spot>
  dock: Record<Seat, Spot>
}

/** Resting places round the ring, as a share of its height: three and four a side. */
const LEFT: [Seat, number][] = [['orion', -0.6], ['zeno', 0], ['luna', 0.58]]
const RIGHT: [Seat, number][] = [['axel', -0.76], ['aria', -0.22], ['nova', 0.3], ['kai', 0.82]]

/** On a narrow panel, clockwise from the top. The shortest names get the crowded bottom. */
const ROUND: Seat[] = ['orion', 'axel', 'luna', 'aria', 'nova', 'zeno', 'kai']

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** `text` is the size of an agent's name in pixels, `top` where the heading ends. */
export function orbitLayout(w: number, h: number, text: number, top: number, narrow: boolean): Orbit {
  return narrow ? roundLayout(w, h, text, top) : wideLayout(w, h, text, top)
}

function wideLayout(w: number, h: number, text: number, top: number): Orbit {
  const cx = w / 2
  const cy = (top + h) / 2
  const tall = h - top
  const ry = tall * 0.46
  const rx = Math.min(w * 0.436, ry * 5.6)
  // A hair of tilt, in line with the planet's own rings. Less on a short
  // panel, where it would take from the gap between two agents.
  const tilt = (-2 * Math.min(1, h / 240) * Math.PI) / 180

  // Two lines of words. The working places spread far enough that the top
  // one's words pass over the agent still resting beyond it on the ring.
  const line = text * 2.45
  const rest = Math.min(text * 1.36, tall * 0.11)
  const beyond = 0.22 * ry - Math.sin(tilt) * rx + rest + line * 0.5 + 3
  const half = Math.min(Math.max(tall * 0.3, beyond, line * 1.6), (tall - line) / 2)
  // The middle two of the four keep nearer each other, clear of the outer two's resting places.
  const near = Math.max(line * 0.52, half * 0.3)
  const step = Math.min(near * 2, half - near)
  const busy = Math.min(text * 1.72, step * 0.46)
  const planet = clamp(tall * 0.21, text * 2, text * 9)
  const gap = text * 0.7

  const home = {} as Record<Seat, Spot>
  const dock = {} as Record<Seat, Spot>
  const seat = (id: Seat, share: number, side: -1 | 1, y: number, deep: boolean) => {
    const across = side * Math.sqrt(1 - share * share) * rx
    const hx = cx + across * Math.cos(tilt) - share * ry * Math.sin(tilt)
    const hy = cy + across * Math.sin(tilt) + share * ry * Math.cos(tilt)
    // At rest the words face the planet; at work they face out, clear of the line to it.
    home[id] = { x: hx, y: hy, words: side < 0 ? 'right' : 'left', room: Math.abs(across) - rest - gap * 2 - planet * (Math.abs(share) > 0.5 ? 0.5 : 2) }
    const reach = Math.max(rx * (deep ? 0.6 : 0.48), planet * 2 + busy + gap * 2)
    const dx = cx + side * reach
    dock[id] = { x: dx, y, words: side < 0 ? 'left' : 'right', room: (side < 0 ? dx : w - dx) - busy - gap * 2 }
  }
  LEFT.forEach(([id, share], i) => seat(id, share, -1, cy + (i - 1) * half, i === 1))
  RIGHT.forEach(([id, share], i) => seat(id, share, 1, cy + [-half, -near, near, half][i], i === 1 || i === 2))
  return { cx, cy, planet, rx, ry, tilt, rest, busy, home, dock }
}

function roundLayout(w: number, h: number, text: number, top: number): Orbit {
  const rest = text * 1.4
  const busy = text * 1.65
  const line = text * 2.45
  const cx = w / 2
  const rx = Math.min(w / 2 - text * 4.6, 190)
  // Words go above the three upper badges and below the rest, so none of them
  // lies between its badge and the planet, where the line to it runs. The two
  // lowest agents sit at nine tenths of the ring's height.
  const first = top + line + busy
  const last = h - text * 2.8 - line - busy
  const ry = (last - first) / 1.9
  const cy = first + ry
  const planet = Math.min(rx * 0.32, ry * 0.32)
  const home = {} as Record<Seat, Spot>
  const dock = {} as Record<Seat, Spot>
  ROUND.forEach((id, i) => {
    const a = ((-90 + (i * 360) / ROUND.length) * Math.PI) / 180
    const [ux, uy] = [Math.cos(a), Math.sin(a)]
    const room = uy > 0.5 ? 2 * Math.abs(ux) * rx * 0.94 - text * 0.6 : text * 9.4
    const spot = (k: number): Spot => {
      // The two beside the top badge lean outward if their words would reach it.
      const beside = uy < 0 && Math.abs(ux) > 0.1
      const shift = beside ? Math.max(0, room / 2 - (Math.abs(ux) * rx * k - busy - text * 0.5)) * Math.sign(ux) : 0
      return { x: cx + ux * rx * k, y: cy + uy * ry * k, words: uy < 0 ? 'above' : 'below', room, shift }
    }
    home[id] = spot(1)
    dock[id] = spot(uy > 0.5 ? 0.98 : 0.94)
  })
  return { cx, cy, planet, rx, ry, tilt: 0, rest, busy, home, dock }
}

/** The line from a working agent to the planet, stopping at its rings. */
export function wire(o: Orbit, id: Seat): string {
  const p = o.dock[id]
  if (p.words === 'below' || p.words === 'above') {
    const far = Math.hypot(o.cx - p.x, o.cy - p.y) || 1
    const [ux, uy] = [(o.cx - p.x) / far, (o.cy - p.y) / far]
    const end = Math.max(o.busy, far - o.planet * 1.5)
    return `M${p.x + ux * o.busy} ${p.y + uy * o.busy}L${p.x + ux * end} ${p.y + uy * end}`
  }
  const side = p.x < o.cx ? 1 : -1
  const ex = o.cx - side * o.planet * 1.42
  const ey = o.cy + (p.y - o.cy) * 0.35
  return `M${p.x + side * o.busy} ${p.y}Q${(p.x + ex) / 2} ${p.y} ${ex} ${ey}`
}
