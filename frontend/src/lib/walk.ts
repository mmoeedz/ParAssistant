/**
 * How an agent gets from one spot in Agent Town to another: along the floor,
 * through a doorway, at one walking pace.
 *
 * Pure geometry, in the artwork's own units (790 wide). The store plans a walk
 * and times it; TownStage draws the very same walk frame by frame. Both read
 * the position from here, so an agent called back half way turns round where
 * it is standing instead of jumping to wherever it was heading.
 */
export interface Point {
  x: number
  y: number
}

/** Which way the body is turned: along the floor, away from us, or to us. */
export type View = 'side' | 'back' | 'front'

export interface Heading {
  /** Milliseconds into the walk. */
  at: number
  view: View
  /** 1 faces right, -1 faces left. Only the side view uses it. */
  flip: 1 | -1
}

export interface Walk {
  points: Point[]
  /** Distance covered on reaching each point. */
  along: number[]
  length: number
  ms: number
  /** Units per millisecond once up to pace. */
  pace: number
  /** performance.now() when it sets off; ahead of now while it waits its turn. */
  startedAt: number
  headings: Heading[]
}

/** The middle of the corridor that runs behind the booths' chairs. */
export const CORRIDOR_Y = 146
/** The clear strip of floor across each room, in front of the furniture. */
export const ROOM_LANE_Y = 258

/**
 * The ways out of the rooms, each a clear column of floor from the room's lane
 * up to the corridor. TownFloor draws a doorway at every one of them.
 */
export const DOORS = {
  lounge: { x: 172, room: 'left' },
  studio: { x: 368, room: 'left' },
  hall: { x: 468, room: 'right' },
} as const

const LEFT_ROOM_EDGE = 450

/** The beat between hearing its name and setting off. */
export const WAKE_MS = 520

/** One pace for everybody, or a queue would bunch up behind its slowest. */
const PACE = 0.07
const SPEED_UP_MS = 260
const SLOW_DOWN_MS = 340
/** Floor covered by one full stride, left foot and right. */
const STRIDE = 32
const CORNER = 9

const gap = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const lengthOf = (points: Point[]) => points.reduce((sum, p, i) => sum + (i ? gap(points[i - 1], p) : 0), 0)
const byBooths = (p: Point) => p.y <= 168

/** From somewhere in a room, out through one door to the corridor. */
function outThrough(p: Point, doorX: number): Point[] {
  const top = { x: doorX, y: CORRIDOR_Y }
  // Already in the doorway, turned back half way: carry on along it.
  if (Math.abs(p.x - doorX) < 14 && p.y < ROOM_LANE_Y + 4) return [p, { x: doorX, y: Math.max(CORRIDOR_Y, p.y - 10) }, top]
  return [p, { x: p.x, y: ROOM_LANE_Y }, { x: doorX, y: ROOM_LANE_Y }, top]
}

function waysOut(p: Point): Point[][] {
  if (byBooths(p)) return [[p, { x: p.x, y: CORRIDOR_Y }]]
  const room = p.x < LEFT_ROOM_EDGE ? 'left' : 'right'
  return Object.values(DOORS).filter((d) => d.room === room).map((d) => outThrough(p, d.x))
}

/** Every sensible way there, shortest first: one for each choice of doors. */
function routes(from: Point, to: Point): Point[][] {
  const sameRoom = !byBooths(from) && !byBooths(to) && from.x < LEFT_ROOM_EDGE === to.x < LEFT_ROOM_EDGE
  if (sameRoom) return [[from, { x: from.x, y: ROOM_LANE_Y }, { x: to.x, y: ROOM_LANE_Y }, to]]
  return waysOut(from)
    .flatMap((out) => waysOut(to).map((back) => [...out, ...[...back].reverse()]))
    .sort((a, b) => lengthOf(a) - lengthOf(b))
}

/** Drops points that go nowhere, then rounds the corners: nobody pivots on the spot. */
function smooth(raw: Point[]): Point[] {
  const points = raw.filter((p, i) => i === 0 || gap(raw[i - 1], p) > 0.5)
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]]
    const ab = gap(a, b)
    const bc = gap(b, c)
    const r = Math.min(CORNER, ab / 2, bc / 2)
    const start = { x: b.x + ((a.x - b.x) * r) / ab, y: b.y + ((a.y - b.y) * r) / ab }
    const end = { x: b.x + ((c.x - b.x) * r) / bc, y: b.y + ((c.y - b.y) * r) / bc }
    for (let k = 0; k <= 5; k++) {
      const t = k / 5
      const u = 1 - t
      out.push({
        x: u * u * start.x + 2 * u * t * b.x + t * t * end.x,
        y: u * u * start.y + 2 * u * t * b.y + t * t * end.y,
      })
    }
  }
  if (points.length > 1) out.push(points[points.length - 1])
  return out
}

/** Distance covered after `ms`: easing off the mark, steady, easing to a stop. */
function covered(walk: Pick<Walk, 'length' | 'ms' | 'pace'>, ms: number): number {
  const t = Math.min(walk.ms, Math.max(0, ms))
  const left = walk.ms - t
  if (t < SPEED_UP_MS) return (walk.pace * t * t) / (2 * SPEED_UP_MS)
  if (left < SLOW_DOWN_MS) return walk.length - (walk.pace * left * left) / (2 * SLOW_DOWN_MS)
  return walk.pace * (t - SPEED_UP_MS / 2)
}

function pointAlong(walk: Pick<Walk, 'points' | 'along'>, distance: number): Point {
  const { points, along } = walk
  let i = 1
  while (i < points.length - 1 && along[i] < distance) i++
  const a = points[i - 1]
  const b = points[i] ?? a
  const span = (along[i] ?? 0) - along[i - 1]
  const t = span > 0 ? Math.min(1, Math.max(0, (distance - along[i - 1]) / span)) : 1
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

/** Where the walker is, `ms` after setting off. */
export function positionOn(walk: Walk, ms: number): Point {
  return pointAlong(walk, covered(walk, ms))
}

/** Which way it is turned at each stretch. `backIn`: the last few steps are backwards, into a chair. */
function headingsOf(walk: Plan, backIn: boolean): Heading[] {
  const out: Heading[] = []
  const STEP = 40
  for (let ms = 0; ms < walk.ms; ms += STEP) {
    const at = covered(walk, ms)
    // Look a little ahead: a person turns their body into the corner.
    const a = pointAlong(walk, at)
    const b = pointAlong(walk, Math.min(walk.length, at + 5))
    const dx = b.x - a.x
    const dy = b.y - a.y
    if (Math.hypot(dx, dy) < 0.4) continue
    const sideways = Math.abs(dx) > Math.abs(dy) * 0.9
    const seating = backIn && !sideways && dy < 0 && walk.length - at < 20
    const view: View = sideways ? 'side' : dy < 0 && !seating ? 'back' : 'front'
    const prev = out[out.length - 1]
    const flip = sideways ? (dx > 0 ? 1 : -1) : (prev?.flip ?? 1)
    if (!prev || prev.view !== view || prev.flip !== flip) out.push({ at: ms, view, flip })
  }
  return out.length ? out : [{ at: 0, view: 'front', flip: 1 }]
}

type Plan = Omit<Walk, 'headings' | 'startedAt'>

function pacedOut(raw: Point[]): Plan | null {
  const points = smooth(raw)
  const along = [0]
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + gap(points[i - 1], points[i]))
  const length = along[along.length - 1]
  if (length < 1) return null
  const ramps = (SPEED_UP_MS + SLOW_DOWN_MS) / 2
  // A step or two never gets up to full pace.
  const pace = Math.min(PACE, length / ramps / 1.2)
  return { points, along, length, pace, ms: Math.round(length / pace + ramps) }
}

/* ------------------------------------------------------------------ queue --
   Agents setting off together do not walk through one another: each waits
   where it is until the floor ahead is clear, and falls in behind. */

/** Everybody else on the floor: walks under way or booked, and people standing. */
export interface Traffic {
  walks: Walk[]
  standing: Point[]
}

/** Clear floor between two people on the move: a whole figure, head to foot. */
const QUEUE_GAP = 50
/** How near a walker may pass somebody who is standing still. */
const PASS_X = 15
const PASS_Y = 9
const TICK_MS = 80
/** Going round by the other door has to save at least this much waiting. */
const DETOUR_MS = 700

const within = (a: Point, b: Point, x: number, y: number) => Math.abs(a.x - b.x) < x && Math.abs(a.y - b.y) < y

/** How long to wait before this walk meets nobody. Null: somebody is standing in the way. */
function waitFor(plan: Plan, traffic: Traffic, now: number): number | null {
  const steps = Math.ceil(plan.ms / TICK_MS)
  const mine = Array.from({ length: steps + 1 }, (_, i) => pointAlong(plan, covered(plan, i * TICK_MS)))
  if (mine.some((p, i) => i > 3 && traffic.standing.some((q) => within(p, q, PASS_X, PASS_Y)))) return null

  // Where the others will be, tick by tick, until the last of them is there.
  const horizon = Math.max(0, ...traffic.walks.map((w) => Math.ceil((w.startedAt + w.ms - now) / TICK_MS)))
  const others = traffic.walks.map((w) => Array.from({ length: horizon + 1 }, (_, i) => {
    const ms = now + i * TICK_MS - w.startedAt
    return { ...positionOn(w, ms), moving: ms > 0 && ms < w.ms }
  }))
  const clear = (wait: number) => others.every((other) => {
    for (let i = 0; i <= Math.max(steps, horizon - wait); i++) {
      const me = mine[Math.min(i, steps)]
      const them = other[Math.min(i + wait, horizon)]
      const moving = i < steps
      if (moving && them.moving ? within(me, them, QUEUE_GAP, QUEUE_GAP)
        : (moving || them.moving) && i > 3 && within(me, them, PASS_X, PASS_Y)) return false
    }
    return true
  })
  for (let wait = 0; wait <= horizon; wait++) if (clear(wait)) return wait * TICK_MS
  return null
}

/**
 * Null when there is nowhere to go. With `traffic`, the walk may start a
 * little later than `now`, or go by the other door, to keep out of the way.
 */
export function planWalk(from: Point, to: Point, toChair: boolean, traffic?: Traffic, now = performance.now()): Walk | null {
  if (gap(from, to) < 1) return null
  const plans = routes({ x: from.x, y: from.y }, { x: to.x, y: to.y })
    .map(pacedOut).filter((p): p is Plan => p !== null)
  if (!plans.length) return null

  let best = plans[0]
  let wait = 0
  if (traffic) {
    let soonest = Infinity
    plans.forEach((plan, i) => {
      const held = waitFor(plan, traffic, now)
      const there = held === null ? Infinity : held + plan.ms + (i ? DETOUR_MS : 0)
      if (there >= soonest) return
      soonest = there
      best = plan
      wait = held ?? 0
    })
    // Somebody is parked right in the way: step round them, but still queue.
    if (soonest === Infinity) wait = waitFor(best, { ...traffic, standing: [] }, now) ?? 0
  }
  return { ...best, headings: headingsOf(best, toChair), startedAt: now + wait }
}

/** How long one full stride takes, so the feet keep up with the floor. */
export function strideMs(walk: Walk): number {
  return Math.round(Math.min(720, Math.max(380, STRIDE / walk.pace)))
}

/** The walk as evenly timed positions, for a linear keyframe animation. */
export function framesOf(walk: Walk): Point[] {
  const n = Math.max(2, Math.ceil(walk.ms / 45))
  return Array.from({ length: n + 1 }, (_, i) => positionOn(walk, (walk.ms * i) / n))
}
