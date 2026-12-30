import { useEffect, useRef } from 'react'

/**
 * The Agent Network's core visualization: a ringed planet. A dark
 * point-cloud globe wrapped by a Saturn-style ring system, two moons in
 * orbit, a starfield, and a meteor shower that makes the planet recoil where
 * each one lands.
 *
 * It is drawn on one canvas, back to front, once per frame. The look is a set
 * of constants (rings, moons, asteroids, colours); the movement is a handful
 * of clocks that only ever speed up or slow down, so a change of phase eases
 * in instead of restarting anything:
 *
 *   spin    the globe turning on the same axis the rings go round
 *   orbit   ring particles, inner rings faster than outer ones
 *   sway    the whole system drifting and slowly rocking its ring plane
 *   recoil  a damped spring that each meteor kicks
 *
 * `phase` and `pulseKey` are driven from real store state by the caller (see
 * AgentNetwork.tsx) — there is no state invented here that doesn't correspond
 * to something the backend actually reported.
 */
export type CorePhase = 'idle' | 'thinking' | 'coordinating' | 'executing'

/** halo: breath length in seconds. rain: meteor loop length multiplier.
    speed: how fast everything that turns, turns. twinkle: seconds. */
const TIMING: Record<CorePhase, { halo: number; rain: number; speed: number; twinkle: number }> = {
  idle: { halo: 4.6, rain: 1, speed: 1, twinkle: 3.2 },
  thinking: { halo: 2.4, rain: 0.74, speed: 1.8, twinkle: 1.8 },
  coordinating: { halo: 2, rain: 0.6, speed: 2.4, twinkle: 1.8 },
  executing: { halo: 1.3, rain: 0.44, speed: 3.6, twinkle: 1 },
}

const INTENSITY: Record<CorePhase, number> = { idle: 1, thinking: 1.1, coordinating: 1.18, executing: 1.3 }

const TAU = Math.PI * 2
const rad = (deg: number) => (deg * Math.PI) / 180

/** How far the ring plane is tipped out of the horizontal, in degrees. */
const RING_TILT = -17
/** How open the plane is: the ry/rx ratio every ring shares. */
const FLAT = 0.25

/** Radians a second for the globe at rest — one turn in about 26 seconds. */
const SPIN = 0.24
/** Radians a second for a ring particle at r = 1, before Kepler slows it. */
const ORBIT = 0.62

/**
 * The ring system: concentric arcs all in the one plane, with gaps between
 * the groups. `r` is the semi-major axis as a multiple of the planet radius.
 */
const RINGS: { r: number; w: number; o: number; c: [number, number, number] }[] = [
  { r: 1.22, w: 0.06, o: 0.3, c: [176, 122, 58] },
  { r: 1.34, w: 0.12, o: 0.62, c: [224, 162, 78] },
  { r: 1.5, w: 0.17, o: 0.9, c: [255, 199, 107] },
  { r: 1.66, w: 0.05, o: 0.35, c: [201, 138, 60] },
  { r: 1.8, w: 0.13, o: 0.7, c: [255, 179, 71] },
  { r: 1.94, w: 0.06, o: 0.32, c: [213, 154, 78] },
]

/** Kepler: the further out, the slower round. */
const orbitRate = (r: number) => ORBIT / Math.pow(r, 1.5)

/** Moons, each on its own ellipse. `from` is where on it the moon starts. */
const MOONS: { rx: number; ry: number; rot: number; dur: number; size: number; from: number }[] = [
  { rx: 1.62, ry: 0.42, rot: RING_TILT, dur: 23, size: 0.085, from: -1.57 },
  { rx: 1.16, ry: 0.62, rot: 34, dur: 31, size: 0.055, from: 1.26 },
]

/**
 * The incoming shower. The first is the hero — a long-tailed fireball out of
 * the upper right; the rest are smaller. Each runs its own loop so the
 * impacts never fall into a visible rhythm.
 */
const ASTEROIDS: { angle: number; dur: number; size: number; big?: boolean }[] = [
  { angle: 326, dur: 7.4, size: 1, big: true },
  { angle: 208, dur: 4.2, size: 0.85 },
  { angle: 24, dur: 5.6, size: 0.65 },
  { angle: 148, dur: 6.3, size: 1 },
]

/** When in each loop the meteor lands — every impact cue keys off this. */
const HIT = 0.34

const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/** Piecewise-linear lookup — the same shape as an SVG values/keyTimes pair. */
function track(p: number, times: number[], values: number[]): number {
  for (let i = 1; i < times.length; i += 1) {
    if (p <= times[i]) {
      const span = times[i] - times[i - 1] || 1
      return values[i - 1] + ((p - times[i - 1]) / span) * (values[i] - values[i - 1])
    }
  }
  return values[values.length - 1]
}

/** A deterministic Fibonacci sphere: height on the axis, and longitude. */
const GLOBE = Array.from({ length: 420 }, (_, i) => {
  const y = 1 - (i / 419) * 2
  return { y, ring: Math.sqrt(1 - y * y), lon: Math.PI * (3 - Math.sqrt(5)) * i, lit: i % 6 === 0, i }
})

/**
 * What the rings are made of. Shared out by ring width, scattered across it,
 * mostly bright ice with some dark rubble — it is the dark ones crossing the
 * bright bands that make the rotation easy to see.
 */
const GRAINS = (() => {
  const rnd = seeded(7)
  return RINGS.flatMap((ring, k) =>
    Array.from({ length: Math.round(ring.w * 360) }, () => ({
      ring: k,
      r: ring.r + (rnd() - 0.5) * ring.w * 0.92,
      a: rnd() * TAU,
      size: 0.006 + rnd() * rnd() * 0.014,
      dark: rnd() < 0.34,
      o: 0.45 + rnd() * 0.55,
    })),
  )
})()

interface Star {
  x: number
  y: number
  r: number
  o: number
  tone: string
  lit: boolean
}

/**
 * Background stars, scattered over the whole panel but kept clear of the
 * planet and its rings. Deterministic from a fixed seed so they hold still
 * between renders instead of re-scattering on every resize.
 */
function starField(count: number, w: number, h: number, cx: number, cy: number, R: number): Star[] {
  const out: Star[] = []
  const rnd = seeded(1337)
  const tones = ['#cfe6ff', '#cfe6ff', '#cfe6ff', '#7fd8ff', '#ffc07a']
  for (let i = 0; i < count * 4 && out.length < count; i += 1) {
    const x = rnd() * w
    const y = rnd() * h
    const t = rnd()
    const pick = rnd()
    const dx = (x - cx) / (R * 2.1)
    const dy = (y - cy) / (R * 2.1 * FLAT + R * 0.5)
    if (dx * dx + dy * dy < 1) continue
    out.push({ x, y, r: 0.5 + t * 1.1, o: 0.25 + t * 0.6, tone: tones[Math.floor(pick * tones.length)], lit: out.length % 3 === 0 })
  }
  return out
}

/** A small irregular rock, drawn once and reused at several sizes. */
const ROCK: [number, number][] = [
  [-1, -0.35], [-0.35, -1], [0.5, -0.9], [1, -0.2], [0.8, 0.6], [0.1, 1], [-0.65, 0.75], [-1, 0.15],
]

function rockPath(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath()
  ROCK.forEach(([x, y], i) => (i ? ctx.lineTo(x * size, y * size) : ctx.moveTo(x * size, y * size)))
  ctx.closePath()
}

function rockFill(ctx: CanvasRenderingContext2D, size: number) {
  const g = ctx.createLinearGradient(-0.6 * size, -size, 0.6 * size, size)
  g.addColorStop(0, '#9c8f7e')
  g.addColorStop(0.55, '#6b6153')
  g.addColorStop(1, '#3b3630')
  return g
}

/** Everything that moves, in one place. Lives in a ref for the component's life. */
function createMotion() {
  return {
    phase: 'idle' as CorePhase,
    speed: 1,
    rain: 1,
    intensity: 1,
    clock: 0,
    breath: 0,
    twinkle: 0,
    spin: 0,
    orbit: 0,
    moons: MOONS.map((m) => m.from),
    // Each meteor starts part-way through its own loop.
    meteors: ASTEROIDS.map((a, i) => ((i * 1.9) / a.dur) % 1),
    /** Recoil: offset in planet radii, ring-plane rock in degrees. */
    kick: { x: 0, y: 0, vx: 0, vy: 0, rock: 0, vrock: 0 },
    pulse: -1,
  }
}
type Motion = ReturnType<typeof createMotion>

function advance(m: Motion, dt: number) {
  const target = TIMING[m.phase]
  const ease = 1 - Math.exp(-dt * 1.6)
  m.speed += (target.speed - m.speed) * ease
  m.rain += (target.rain - m.rain) * ease
  m.intensity += (INTENSITY[m.phase] - m.intensity) * ease

  m.clock += dt
  m.breath += dt / target.halo
  m.twinkle += dt / target.twinkle
  m.spin += dt * SPIN * m.speed
  m.orbit += dt * m.speed
  // Moons are heavy: they pick up only a little of the extra pace.
  MOONS.forEach((moon, i) => (m.moons[i] += (dt * TAU * (0.7 + 0.3 * m.speed)) / moon.dur))

  ASTEROIDS.forEach((a, i) => {
    const before = m.meteors[i]
    const next = before + dt / (a.dur * m.rain)
    if (before < HIT && next >= HIT) {
      const force = a.big ? 1 : 0.42 * a.size
      m.kick.vx -= Math.cos(rad(a.angle)) * force * 0.34
      m.kick.vy -= Math.sin(rad(a.angle)) * force * 0.34
      m.kick.vrock += (Math.cos(rad(a.angle)) > 0 ? 1 : -1) * force * 13
    }
    m.meteors[i] = next % 1
  })

  // Small fixed steps, so a slow frame cannot make the spring overshoot.
  const steps = Math.max(1, Math.ceil(dt / 0.016))
  const s = dt / steps
  const k = m.kick
  for (let i = 0; i < steps; i += 1) {
    k.vx += (-46 * k.x - 5.2 * k.vx) * s
    k.vy += (-46 * k.y - 5.2 * k.vy) * s
    k.vrock += (-26 * k.rock - 3.4 * k.vrock) * s
    k.x += k.vx * s
    k.y += k.vy * s
    k.rock += k.vrock * s
  }

  if (m.pulse >= 0) m.pulse = m.pulse + dt / 1.4 >= 1 ? -1 : m.pulse + dt / 1.4
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, stars: Star[], m: Motion) {
  // Sized off the shorter side so the planet stays circular, then held down
  // far enough that the widest ring still clears the panel's sides.
  const R = Math.min(w, h) * 0.26
  const cx = w * 0.47 + R * (m.kick.x + 0.022 * Math.sin(m.clock * 0.37))
  const cy = h * 0.53 + R * (m.kick.y + 0.035 * Math.sin(m.clock * 0.62))
  const roll = rad(RING_TILT + 2.6 * Math.sin(m.clock * 0.23) + m.kick.rock)
  const flat = FLAT + 0.035 * Math.sin(m.clock * 0.19 + 1)
  const lift = Math.sqrt(1 - flat * flat)
  const cosR = Math.cos(roll)
  const sinR = Math.sin(roll)
  const blink = (i: number, step: number) =>
    1 - 0.225 * (1 - Math.cos(TAU * (m.twinkle - i * step)))

  /* ---- stars, behind everything ---- */
  stars.forEach((s, i) => {
    ctx.globalAlpha = s.lit ? s.o * blink(i % 17, 0.066) : s.o
    ctx.fillStyle = s.tone
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r, 0, TAU)
    ctx.fill()
  })

  /* ---- a faint warm bloom, so the rings sit in something ---- */
  const breath = 0.5 - 0.5 * Math.cos(TAU * m.breath)
  const haloR = R * 2.05 * (1 + 0.08 * breath)
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR)
  halo.addColorStop(0, 'rgba(255,157,46,0.15)')
  halo.addColorStop(0.45, 'rgba(255,122,34,0.085)')
  halo.addColorStop(0.75, 'rgba(255,106,26,0.03)')
  halo.addColorStop(1, 'rgba(255,106,26,0)')
  ctx.globalAlpha = 0.8 + 0.2 * breath
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(cx, cy, haloR, 0, TAU)
  ctx.fill()

  /* ---- the ring plane, one half at a time ----
     Longitude 0 faces the viewer and grows to the right, so the near side
     always travels left to right, the way the globe under it turns. */
  const inPlane = (r: number, a: number) => {
    const x = Math.sin(a) * r * R
    const z = Math.cos(a) * r * R * flat
    return { x: cx + x * cosR - z * sinR, y: cy + x * sinR + z * cosR }
  }

  // One brighter reach per ring, carried round at that ring's own speed.
  const bands = RINGS.map((ring) => {
    const at = m.orbit * orbitRate(ring.r)
    const g = ctx.createConicGradient(roll, cx, cy)
    for (let i = 0; i <= 36; i += 1) {
      const screen = (i / 36) * TAU
      const lon = Math.atan2(Math.cos(screen), Math.sin(screen) / flat)
      const glint = Math.pow(0.5 + 0.5 * Math.cos(lon - at), 5) + 0.6 * Math.pow(0.5 + 0.5 * Math.cos(lon - at - 2.6), 9)
      const mix = Math.min(1, glint) * 0.4
      // Towards pale gold, not white: the rings must stay the colour they are.
      const [r, gg, b] = ring.c.map((c, n) => Math.round(c + ([255, 232, 176][n] - c) * mix))
      g.addColorStop(i / 36, `rgb(${r},${gg},${b})`)
    }
    return g
  })

  const ringHalf = (near: boolean) => {
    const group = Math.min((near ? 0.95 : 0.85) * m.intensity, 1)
    RINGS.forEach((ring, k) => {
      const rx = R * ring.r
      const arc = () => {
        ctx.beginPath()
        ctx.ellipse(cx, cy, rx, rx * flat, roll, near ? 0 : Math.PI, near ? Math.PI : TAU)
        ctx.stroke()
      }
      ctx.strokeStyle = bands[k]
      // Two wide, faint passes stand in for the blur the glow used to need.
      ctx.globalAlpha = group * ring.o * 0.17
      ctx.lineWidth = R * (ring.w + 0.1)
      arc()
      ctx.globalAlpha = group * ring.o * 0.32
      ctx.lineWidth = R * (ring.w + 0.04)
      arc()
      ctx.globalAlpha = group * ring.o
      ctx.lineWidth = R * ring.w
      arc()
    })
    GRAINS.forEach((g) => {
      const a = g.a + m.orbit * orbitRate(g.r)
      const depth = Math.cos(a)
      if (depth > 0 !== near) return
      const p = inPlane(g.r, a)
      ctx.globalAlpha = Math.min(1, group * g.o * (0.62 + 0.38 * depth))
      ctx.fillStyle = g.dark ? '#7a4c14' : '#ffe9bd'
      ctx.beginPath()
      ctx.arc(p.x, p.y, Math.max(0.35, R * g.size * (0.86 + 0.24 * depth)), 0, TAU)
      ctx.fill()
    })
  }

  const moonHalf = (near: boolean) =>
    MOONS.forEach((moon, i) => {
      const a = m.moons[i]
      if (Math.cos(a) > 0 !== near) return
      const rot = rad(moon.rot) + (roll - rad(RING_TILT))
      const x = Math.sin(a) * moon.rx * R
      const y = Math.cos(a) * moon.ry * R
      const size = R * moon.size * (1 + 0.14 * Math.cos(a))
      ctx.save()
      ctx.globalAlpha = 0.86 + 0.14 * Math.cos(a)
      ctx.translate(cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot))
      ctx.rotate(m.clock * (TAU / (moon.dur * 0.6)))
      rockPath(ctx, size)
      ctx.fillStyle = rockFill(ctx, size)
      ctx.fill()
      ctx.strokeStyle = 'rgba(185,168,147,0.28)'
      ctx.lineWidth = size * 0.06
      ctx.stroke()
      ctx.restore()
    })

  ringHalf(false)
  moonHalf(false)

  /* ---- the planet ---- */
  const pop = reduceMotion
    ? 1
    : m.meteors.reduce((acc, p) => acc * track(p, [0, HIT, HIT + 0.03, HIT + 0.1, HIT + 0.18, 1], [1, 1, 1.05, 0.992, 1, 1]), 1)
  ctx.save()
  ctx.globalAlpha = 1
  ctx.translate(cx, cy)
  ctx.scale(pop, pop)
  const body = ctx.createRadialGradient(-0.2 * R, -0.36 * R, 0, -0.2 * R, -0.36 * R, 1.56 * R)
  body.addColorStop(0, '#14161c')
  body.addColorStop(0.38, '#0a0b0f')
  body.addColorStop(0.76, '#040507')
  body.addColorStop(1, '#000000')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, TAU)
  ctx.fill()

  GLOBE.forEach((p) => {
    const lon = p.lon + m.spin
    const x = Math.sin(lon) * p.ring
    const z = Math.cos(lon) * p.ring
    // Tip the pole towards the viewer by the same angle the rings are open.
    const y = -(p.y * lift - z * flat)
    const depth = (p.y * flat + z * lift + 1) / 2
    const o = 0.18 + depth * 0.72
    ctx.globalAlpha = p.lit ? o * blink(p.i % 23, 0.041) : o
    ctx.fillStyle = depth > 0.5 ? '#d8ecff' : '#6ea6e2'
    ctx.beginPath()
    ctx.arc((x * cosR - y * sinR) * R, (x * sinR + y * cosR) * R, R * (0.0055 + depth * 0.0085), 0, TAU)
    ctx.fill()
  })

  // Cool limb light, held to the outermost edge only: with a black body this
  // is all that separates the planet from the equally dark panel behind it.
  ctx.globalAlpha = 1
  const limb = ctx.createRadialGradient(0, 0, 0, 0, 0, R)
  limb.addColorStop(0, 'rgba(43,168,255,0)')
  limb.addColorStop(0.86, 'rgba(43,168,255,0)')
  limb.addColorStop(0.96, 'rgba(63,184,255,0.24)')
  limb.addColorStop(1, 'rgba(143,224,255,0.46)')
  ctx.fillStyle = limb
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, TAU)
  ctx.fill()

  /* ---- impact waves, spreading across the planet's surface ---- */
  if (!reduceMotion) {
    ctx.beginPath()
    ctx.arc(0, 0, R, 0, TAU)
    ctx.clip()
    ctx.strokeStyle = '#ffd9a0'
    ctx.lineWidth = R * 0.028
    ASTEROIDS.forEach((a, i) => {
      const p = m.meteors[i]
      if (p < HIT || p > HIT + 0.22) return
      ctx.globalAlpha = track(p, [HIT, HIT + 0.04, HIT + 0.22], [0, 0.85, 0])
      ctx.beginPath()
      ctx.arc(Math.cos(rad(a.angle)) * R * 0.97, Math.sin(rad(a.angle)) * R * 0.97,
        track(p, [HIT, HIT + 0.22], [0, R * 0.55]), 0, TAU)
      ctx.stroke()
    })
  }
  ctx.restore()

  ringHalf(true)
  moonHalf(true)

  /* ---- the shower: meteors in from off-panel, and the flash where each
          one lands on the limb ---- */
  if (!reduceMotion) {
    const flyFrom = Math.max(R * 2.7, Math.hypot(w, h) * 0.62)
    const landAt = R * 0.97
    ASTEROIDS.forEach((a, i) => {
      const p = m.meteors[i]
      const big = Boolean(a.big)
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rad(a.angle))

      const o = track(p, [0, 0.06, HIT - 0.02, HIT, 1], [0, 1, 1, 0, 0])
      if (o > 0) {
        const tail = R * (big ? 1.5 : 0.42 * a.size)
        const half = R * (big ? 0.085 : 0.03 * a.size)
        const head = R * (big ? 0.055 : 0.024 * a.size)
        ctx.save()
        ctx.translate(flyFrom + (landAt - flyFrom) * (p / HIT), 0)
        const fire = ctx.createLinearGradient(0, 0, tail, 0)
        fire.addColorStop(0, 'rgba(255,255,255,0.95)')
        fire.addColorStop(0.14, 'rgba(255,224,137,0.85)')
        fire.addColorStop(0.42, 'rgba(255,140,26,0.55)')
        fire.addColorStop(0.78, 'rgba(255,61,10,0.2)')
        fire.addColorStop(1, 'rgba(255,61,10,0)')
        ctx.fillStyle = fire
        for (const [spread, alpha] of [[2.3, 0.22], [1.5, 0.3], [1, 1]]) {
          ctx.globalAlpha = o * alpha
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(tail, -half * spread)
          ctx.lineTo(tail, half * spread)
          ctx.closePath()
          ctx.fill()
        }
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, head * 3.4)
        glow.addColorStop(0, 'rgba(255,214,140,0.75)')
        glow.addColorStop(1, 'rgba(255,140,26,0)')
        ctx.globalAlpha = o
        ctx.fillStyle = glow
        ctx.beginPath()
        ctx.arc(0, 0, head * 3.4, 0, TAU)
        ctx.fill()
        if (big) {
          ctx.rotate(m.clock * 2.4)
          rockPath(ctx, head)
          ctx.fillStyle = rockFill(ctx, head)
          ctx.fill()
          ctx.fillStyle = 'rgba(255,181,69,0.4)'
          ctx.fill()
        } else {
          ctx.fillStyle = '#fffaf0'
          ctx.beginPath()
          ctx.arc(0, 0, head, 0, TAU)
          ctx.fill()
        }
        ctx.restore()
      }

      if (p >= HIT && p <= HIT + 0.14) {
        ctx.globalAlpha = track(p, [HIT, HIT + 0.04, HIT + 0.14], [0, 0.95, 0])
        ctx.strokeStyle = '#ffc98a'
        ctx.lineWidth = R * (big ? 0.032 : 0.022)
        ctx.beginPath()
        ctx.arc(landAt, 0, track(p, [HIT, HIT + 0.06, HIT + 0.14], [0, R * (big ? 0.3 : 0.18), R * (big ? 0.44 : 0.27)]), 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
    })
  }

  /* ---- one soft outward pulse per completed task ---- */
  if (m.pulse >= 0) {
    const e = 1 - Math.pow(1 - m.pulse, 3)
    ctx.globalAlpha = 0.8 * (1 - e)
    ctx.strokeStyle = '#ffd9a0'
    ctx.lineWidth = R * 0.04
    ctx.beginPath()
    ctx.arc(cx, cy, R * (1 + 0.6 * e), 0, TAU)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

export function CoreOrb({
  phase,
  pulseKey,
}: {
  phase: CorePhase
  /** Bumped by the caller once per task that just succeeded — one soft
      outward pulse per bump, then it's gone. 0 means "none yet". */
  pulseKey: number
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motion = useRef<Motion | null>(null)
  if (!motion.current) motion.current = createMotion()
  const repaint = useRef<() => void>(() => {})

  useEffect(() => {
    const m = motion.current
    if (!m) return
    m.phase = phase
    if (reduceMotion) {
      m.intensity = INTENSITY[phase]
      repaint.current()
    }
  }, [phase])

  useEffect(() => {
    if (pulseKey > 0 && !reduceMotion && motion.current) motion.current.pulse = 0
  }, [pulseKey])

  useEffect(() => {
    const box = boxRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    const m = motion.current
    if (!box || !canvas || !ctx || !m) return

    let w = 0
    let h = 0
    let bleed = 0
    let ratio = 1
    let stars: Star[] = []

    const paint = () => {
      if (!w || !h) return
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(ratio, 0, 0, ratio, bleed * ratio, bleed * ratio)
      draw(ctx, w, h, stars, m)
    }
    repaint.current = paint

    // The canvas runs past the orb's own box on every side: meteors fly in
    // from beyond it, and the panel's clip-path is what trims them.
    const measure = () => {
      const r = box.getBoundingClientRect()
      if (!r.width || !r.height) return
      w = r.width
      h = r.height
      ratio = Math.min(window.devicePixelRatio || 1, 2)
      bleed = Math.ceil(Math.max(w, h) * 0.1)
      canvas.width = Math.round((w + bleed * 2) * ratio)
      canvas.height = Math.round((h + bleed * 2) * ratio)
      canvas.style.width = `${w + bleed * 2}px`
      canvas.style.height = `${h + bleed * 2}px`
      canvas.style.left = `${-bleed}px`
      canvas.style.top = `${-bleed}px`
      stars = starField(54, w, h, w * 0.47, h * 0.53, Math.min(w, h) * 0.26)
      paint()
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)

    let frame = 0
    if (!reduceMotion) {
      let last = performance.now()
      const loop = (now: number) => {
        // Capped, so coming back to a hidden window does not lurch.
        advance(m, Math.min(0.12, Math.max(0, (now - last) / 1000)))
        last = now
        paint()
        frame = requestAnimationFrame(loop)
      }
      frame = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])

  return (
    <div className="cw" ref={boxRef}>
      <canvas ref={canvasRef} aria-hidden="true" data-phase={phase} />
    </div>
  )
}
