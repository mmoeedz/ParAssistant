import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useSession } from '@/store/session'
import { framesOf, strideMs, type Heading, type Point, type Walk } from '@/lib/walk'
import { AGENTS, agentStation, type AgentDef, type AgentRuntime } from '@/types/agents'
import { FLOOR_BASE_H, TownFloor } from './TownFloor'
import { CHAIR_DROP, ChairBack, ChairBase, ChairFront, ChairSide, EmptyChair } from './Workstation'
import './town.css'

/**
 * The room itself, without the chrome around it.
 *
 * Split out of AgentTown so the dashboard panel and the full Agents view can
 * show the same town rather than two drifting copies of it. Everything about
 * the people is here; the header, footer and tabs belong to whoever frames it.
 */

export const WORKING = new Set(['working', 'thinking', 'waiting', 'handoff'])

/** The artwork's own size. The room is always drawn at exactly this shape. */
export const FLOOR_W = 790

/**
 * How deep the floor may be drawn, in artwork units.
 *
 * The room is 790 units wide and its rooms stretch downwards from the
 * corridor (see TownFloor) — so when the stage is taller than 790:350, the
 * honest way to use the extra height is to draw more floor at the same
 * scale, not to scale the pixel art up or leave a dead band. The ceiling is
 * where the room still reads as one furnished office: past it, all a taller
 * panel added was a long run of bare tiles through the middle. The panel is
 * held to the same ratio (see --town-deep in town.css), so there is nothing
 * left over to letterbox either.
 */
export const FLOOR_H_MAX = 470

/**
 * The floor depth that fills this stage at its current shape.
 *
 * Only ever *extends* the floor: a stage wider than 790:350 keeps the base
 * depth and letterboxes sideways (the CSS on .town__room does that part), so
 * nothing in the drawing is ever cropped. The stage's size never depends on
 * this value — its height comes from its grid row or its own aspect-ratio —
 * so measuring it cannot feed back on itself.
 */
export function useFloorH(ref: RefObject<HTMLElement | null>, maxWidth = Infinity): number {
  const [floorH, setFloorH] = useState(FLOOR_BASE_H)

  useLayoutEffect(() => {
    const stage = ref.current
    if (!stage) return
    const measure = () => {
      const r = stage.getBoundingClientRect()
      if (!r.width || !r.height) return
      const width = Math.min(r.width, maxWidth)
      const next = Math.round(
        Math.min(FLOOR_H_MAX, Math.max(FLOOR_BASE_H, (FLOOR_W * r.height) / width)),
      )
      setFloorH((prev) => (Math.abs(prev - next) < 2 ? prev : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [ref, maxWidth])

  return floorH
}

/**
 * The stage's inline style: the floor depth for the room's CSS fit, and an
 * optional ceiling on how wide the room may be drawn, so a 3440px monitor
 * gets a composed dashboard rather than a two-metre-wide office.
 */
export function stageStyle(floorH: number, maxWidth?: number): CSSProperties {
  return {
    ['--floor-h' as string]: floorH,
    ...(maxWidth ? { ['--town-max' as string]: `${maxWidth}px` } : {}),
  } as CSSProperties
}

export function TownStage({ maxWidth }: { maxWidth?: number } = {}) {
  const agents = useSession((s) => s.agents)
  const overrides = useSession((s) => s.townOverrides)
  const stageRef = useRef<HTMLDivElement>(null)
  const peopleRef = useRef<SVGGElement>(null)
  const floorH = useFloorH(stageRef, maxWidth)

  const roster = AGENTS.filter((a) => a.id !== 'paradox')
  const lit = roster
    .filter((a) => agents[a.id].atStation && WORKING.has(agents[a.id].state))
    .map((a) => a.station.id)
    .join(' ')

  useDepthOrder(peopleRef, roster.map((a) => depthOf(agents[a.id])).join(''))

  return (
    <div className="town__stage" ref={stageRef} style={stageStyle(floorH, maxWidth)}>
      <div className="town__room" role="img"
           aria-label="Agent Town — where the Paradox agents work">
        {/* The floor is its own layer, so a walking agent repaints only itself. */}
        <svg viewBox={`0 0 ${FLOOR_W} ${floorH}`} className="town__layer"
             preserveAspectRatio="none">
          <TownFloor height={floorH} lit={lit} chairs={false} />
        </svg>
        <svg viewBox={`0 0 ${FLOOR_W} ${floorH}`} className="town__layer town__layer--people"
             preserveAspectRatio="none">
          {/* A chair is drawn here while it is empty, and by its owner while not. */}
          <g>
            {roster.map((agent) => {
              if (agents[agent.id].atStation) return null
              const { x, y } = agentStation(overrides, agent.id)
              return (
                <g key={agent.id} className="town__chair" transform={`translate(${x} ${y + CHAIR_DROP})`}>
                  <EmptyChair tone={agent.color} green={agent.id === 'kai'} />
                </g>
              )
            })}
          </g>
          <g ref={peopleRef}>
            {roster.map((agent) => (
              <Character key={agent.id} def={agent} runtime={agents[agent.id]}
                         reach={agentStation(overrides, agent.id).reach} />
            ))}
          </g>
        </svg>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ character -- */

/** Small differences so the agents read as people, not clones. */
export const SKIN: Record<string, string> = {
  orion: '#e8c9a8',
  zeno: '#c98f63',
  luna: '#f0d5b8',
  nova: '#a9714a',
  axel: '#e8c9a8',
  aria: '#f2ddc6',
  kai: '#c98f63',
}

export const HAIR_COLOR: Record<string, string> = {
  orion: '#2b2118',
  zeno: '#4a2c17',
  luna: '#6b2f4a',
  nova: '#1c1a1f',
  axel: '#3a2a1c',
  aria: '#5a4030',
  kai: '#241d16',
}

// Each path is drawn over the 13-wide head that starts at y = -42.
export const HAIR: Record<string, string> = {
  default: 'M-7 -38.5 q0 -5 6.5 -5 q6.5 0 6.5 5 l0 1.5 l-13 0 z',
  // short crop
  orion: 'M-7 -38.5 q0 -5 6.5 -5 q6.5 0 6.5 5 l0 1.5 l-13 0 z',
  // side part
  zeno: 'M-7 -38 q0 -5.5 6.5 -5.5 q6.5 0 6.5 5.5 l0 1 l-9 0 l-1.5 -3 l-2 3 z',
  // long hair down the sides
  luna: 'M-7.5 -38 q0 -5.5 7 -5.5 q7 0 7 5.5 l0 8 l-2.5 0 l0 -7 l-9 0 l0 7 l-2.5 0 z',
  // bun
  nova: 'M-7 -38.5 q0 -5 6.5 -5 q6.5 0 6.5 5 l0 1.5 l-13 0 z M4.5 -44.5 a2.6 2.6 0 1 1 0.1 0 z',
  // messy
  axel: 'M-7 -38 q0 -5.5 6.5 -5.5 q6.5 0 6.5 5.5 l0 1 l-2 -2 l-2 2 l-2.5 -2.5 l-2 2.5 l-2 -2 l-2 2 z',
  // bob
  aria: 'M-7.5 -38 q0 -5.5 7 -5.5 q7 0 7 5.5 l0 4.5 l-2.5 0 l0 -3.5 l-9 0 l0 3.5 l-2.5 0 z',
  // cap
  kai: 'M-7.5 -38.5 q0 -5 7 -5 q7 0 7 5 l0 1 l-14 0 z M6.5 -38.5 l4 1 l0 1.5 l-4 -0.5 z',
}

/** Trousers: each their own, and light enough to see the legs move on a dark floor. */
export const TROUSERS: Record<string, string> = {
  orion: '#4d6480',
  zeno: '#7a644d',
  luna: '#4c7458',
  nova: '#5e6878',
  axel: '#62567d',
  aria: '#486d85',
  kai: '#70664a',
}

/** Matched to the people painted into the floor, which are a little taller. */
const SCALE = 1.15

/** So agents walking at the same time don't all step on the same beat. */
function phaseOffset(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h % 260
}

/**
 * Moves an element along the agent's walk as one continuous animation, at one
 * pace, round the corners. The element's own style already puts it at the end
 * of the walk, so there is nothing to snap to when it finishes; and it can join
 * part way, which is what happens when the page is opened mid-walk.
 */
function useWalk(ref: RefObject<Element | null>, walk: Walk | null, frame: (p: Point) => Keyframe) {
  const draw = useRef(frame)
  draw.current = frame
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !walk || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = el.animate(framesOf(walk).map((p) => draw.current(p)), {
      duration: walk.ms,
      easing: 'linear',
      // Holds the first step until the clock starts, and the last one until the
      // store says it has arrived. Without it the destination shows for a frame.
      fill: 'both',
    })
    // Same clock as the store's, so both always agree on where the walker is.
    animation.startTime = walk.startedAt
    return () => animation.cancel()
  }, [ref, walk])
}

/**
 * Who is drawn in front of whom. People at their desks are furthest back, the
 * lanes run in front of the desks, and everyone's own spot is in front of the
 * lanes. SVG paints in document order, so whoever changes place is moved, and
 * only them: moving a walker would make it lose its step.
 */
const depthOf = (runtime: AgentRuntime) => (runtime.atStation ? 0 : runtime.walk ? 1 : 2)

function useDepthOrder(ref: RefObject<SVGGElement | null>, depths: string) {
  const drawn = useRef(new Map<Element, number>())
  useLayoutEffect(() => {
    const layer = ref.current
    if (!layer) return
    const depth = (el: Element) => Number((el as SVGElement).dataset.depth)
    const people = [...layer.children]
    const order = people.filter((el) => (drawn.current.get(el) ?? 2) === depth(el))
    for (const el of people) {
      if (order.includes(el)) continue
      const at = order.findIndex((other) => depth(other) > depth(el))
      const next = at < 0 ? null : order[at]
      if (el.nextElementSibling !== next) layer.insertBefore(el, next)
      order.splice(at < 0 ? order.length : at, 0, el)
    }
    drawn.current = new Map(people.map((el) => [el, depth(el)]))
  }, [ref, depths])
}

const STANDING: Heading = { at: 0, view: 'front', flip: 1 }

/** Which way the agent is turned at this point of its walk. */
function useHeading(walk: Walk | null): Heading {
  const [heading, setHeading] = useState(STANDING)
  useLayoutEffect(() => {
    if (!walk) {
      setHeading(STANDING)
      return
    }
    const now = performance.now() - walk.startedAt
    setHeading(walk.headings.filter((h) => h.at <= now).pop() ?? walk.headings[0])
    const turns = walk.headings
      .filter((h) => h.at > now)
      .map((h) => setTimeout(() => setHeading(h), h.at - now))
    return () => turns.forEach(clearTimeout)
  }, [walk])
  return heading
}

/** Sat facing us, side on while the chair comes round, or turned to the desk. */
type Facing = 'front' | 'side' | 'desk'

/**
 * Sitting down to work, step by step: settle into the chair, swivel round to
 * the desk, roll up to it. And all of it backwards before getting up.
 */
function useSwivel(atDesk: boolean, working: boolean): { facing: Facing; close: boolean } {
  const start = atDesk && working
  const [seat, setSeat] = useState<{ facing: Facing; close: boolean }>(
    // Already at work when the page opens: no need to act the sitting down.
    { facing: start ? 'desk' : 'front', close: start },
  )
  const now = useRef(seat.facing)
  useLayoutEffect(() => {
    const go = (facing: Facing, close: boolean) => {
      now.current = facing
      setSeat({ facing, close })
    }
    if (!atDesk) {
      go('front', false)
      return
    }
    const steps: [number, Facing, boolean][] = working
      ? now.current === 'desk'
        ? [[0, 'desk', true]]
        : [[520, 'side', false], [700, 'desk', false], [860, 'desk', true]]
      : now.current === 'front'
        ? []
        : [[0, 'desk', false], [240, 'side', false], [420, 'front', false]]
    const timers = steps.map(([ms, facing, close]) => setTimeout(() => go(facing, close), ms))
    return () => timers.forEach(clearTimeout)
  }, [atDesk, working])
  return seat
}

/**
 * One agent, drawn as a person.
 *
 * The limbs are real joints: thigh and shin, upper arm and forearm, each
 * turning where a body turns. Walking across the floor it is seen side on and
 * takes proper strides, arms swinging against the legs; walking away from us
 * we see its back; coming towards us, or at its desk, its face.
 */
function Character({ def, runtime, reach }: { def: AgentDef; runtime: AgentRuntime; reach: number }) {
  const ref = useRef<SVGGElement>(null)
  const { walk } = runtime
  const place = (p: Point) => `translate(${p.x}px, ${p.y}px) scale(${SCALE})`
  useWalk(ref, walk, (p) => ({ transform: place(p) }))
  const { view, flip } = useHeading(walk)

  const working = WORKING.has(runtime.state)
  const seated = runtime.atStation && working
  const { facing, close } = useSwivel(runtime.atStation, working)
  const asleep = runtime.state === 'standby'
  const bubbleW = (runtime.says?.length ?? 0) * 5.1 + 14

  return (
    <g
      ref={ref}
      className="ch"
      data-state={runtime.state}
      data-walking={Boolean(walk)}
      data-seated={seated}
      data-at-desk={runtime.atStation}
      data-depth={depthOf(runtime)}
      style={{
        transform: place(runtime),
        color: def.color,
        ['--step-ms' as string]: `${walk ? strideMs(walk) : 520}ms`,
        ['--phase-ms' as string]: `${-phaseOffset(def.id)}ms`,
      }}
    >
      {runtime.atStation ? (
        <Seated def={def} facing={facing} rollUp={close ? reach / SCALE : 0} />
      ) : (
        <>
          <ellipse cy="1" rx="13" ry="3.8" fill={def.color} className="ch__shadow" />
          {view === 'side' ? (
            <g key={`side${flip}`} transform={`scale(${flip} 1)`}>
              <SideFigure def={def} />
            </g>
          ) : (
            <FacingFigure key={view} def={def} back={view === 'back'} />
          )}
        </>
      )}

      {asleep ? (
        <text x="13" y="-44" className="ch__z" fill={def.color}>
          z
        </text>
      ) : null}

      {runtime.says ? (
        <g className="ch__bubble" transform={`translate(${-bubbleW / 2} -65)`}>
          <rect width={bubbleW} height="17" rx="6"
                fill="var(--surface-solid)" stroke={def.color} strokeOpacity="0.6" />
          <text x="7" y="12" className="ch__says" fill="var(--text)">
            {runtime.says}
          </text>
        </g>
      ) : null}
    </g>
  )
}

const SHOE = '#b4bac4'
const shade = (color: string) => `color-mix(in srgb, ${color} 68%, #000)`

/** Seen from the front, or from behind on the way up to the corridor. */
function FacingFigure({ def, back }: { def: AgentDef; back: boolean }) {
  const skin = SKIN[def.id] ?? '#e8c9a8'
  const hair = HAIR_COLOR[def.id] ?? '#2b2118'
  const trousers = TROUSERS[def.id] ?? '#212f38'
  return (
    <g className="ch__turn">
      <g className="ch__body">
        <g className="ch__legs">
          <g className="ch__leg ch__leg--l">
            <rect x="-6" y="-13" width="4.5" height="13" rx="1.5" fill={trousers} />
            <rect x="-6.8" y="-2.6" width="6" height="3" rx="1.2" fill={SHOE} />
          </g>
          <g className="ch__leg ch__leg--r">
            <rect x="1.5" y="-13" width="4.5" height="13" rx="1.5" fill={trousers} />
            <rect x="0.8" y="-2.6" width="6" height="3" rx="1.2" fill={SHOE} />
          </g>
        </g>

        {/* torso, in the agent's colour */}
        <rect x="-8.5" y="-28" width="17" height="17" rx="3.5" fill={def.color} />
        <rect x="-8.5" y="-28" width="17" height="5" rx="3" fill="#fff" opacity="0.16" />
        <rect x="-8.5" y="-14.5" width="17" height="2.6" fill="#000" opacity="0.22" />
        {back ? null : <rect x="-2" y="-28" width="4" height="6" rx="1.4" fill="#fff" opacity="0.2" />}

        <g className="ch__arm ch__arm--l">
          <rect x="-11.5" y="-26" width="3.5" height="12" rx="1.75" fill={def.color} />
          <circle cx="-9.75" cy="-13.5" r="1.9" fill={skin} />
        </g>
        <g className="ch__arm ch__arm--r">
          <rect x="8" y="-26" width="3.5" height="12" rx="1.75" fill={def.color} />
          <circle cx="9.75" cy="-13.5" r="1.9" fill={skin} />
        </g>

        <g className="ch__head">
          <rect x="-6.5" y="-42" width="13" height="13.5" rx="4" fill={skin} />
          <path d={HAIR[def.id] ?? HAIR.default} fill={hair} />
          {back ? (
            <rect x="-6.6" y="-41" width="13.2" height="9.6" rx="3.4" fill={hair} />
          ) : (
            <>
              <rect x="-3.4" y="-35" width="1.9" height="2.4" rx="0.9" fill="#22303a" />
              <rect x="1.5" y="-35" width="1.9" height="2.4" rx="0.9" fill="#22303a" />
            </>
          )}
        </g>
      </g>
    </g>
  )
}

function SideHead({ id }: { id: string }) {
  const skin = SKIN[id] ?? '#e8c9a8'
  const hair = HAIR_COLOR[id] ?? '#2b2118'
  return (
    <>
      <rect x="-6" y="-42" width="12.8" height="13.5" rx="4" fill={skin} />
      <rect x="6" y="-34.6" width="1.9" height="2.6" rx="0.9" fill={skin} />
      <path d={HAIR[id] ?? HAIR.default} fill={hair} />
      <rect x="-7" y="-39.5" width="5.4" height="8.6" rx="2.4" fill={hair} />
      <rect x="3.2" y="-35.4" width="1.8" height="2.5" rx="0.9" fill="#22303a" />
    </>
  )
}

/**
 * An agent and its chair, which move as one from the moment it sits down. The
 * castors stay where they are while everything above them turns.
 */
function Seated({ def, facing, rollUp }: { def: AgentDef; facing: Facing; rollUp: number }) {
  const chair = { tone: def.color, green: def.id === 'kai' }
  // The chair is drawn at the floor's scale, its owner at the people's.
  const asChair = `translate(0 ${CHAIR_DROP / SCALE}) scale(${1 / SCALE})`
  return (
    <g className="st" style={{ transform: `translateY(${-rollUp}px)` }}>
      <g transform={asChair}><ChairBase /></g>
      <ellipse cy="1" rx="13" ry="3.8" fill={def.color} className="ch__shadow" />
      <g key={facing} className="st__turn" data-facing={facing}>
        {facing === 'front' ? (
          <>
            <g transform={asChair}><ChairFront {...chair} /></g>
            <FacingFigure def={def} back={false} />
          </>
        ) : facing === 'side' ? (
          <>
            <g transform={asChair}><ChairSide {...chair} /></g>
            <SittingSideOn def={def} />
          </>
        ) : (
          <>
            <TypingFigure def={def} />
            <g transform={asChair}><ChairBack {...chair} /></g>
          </>
        )}
      </g>
    </g>
  )
}

/** The moment in between, knees swinging round with the seat. */
function SittingSideOn({ def }: { def: AgentDef }) {
  const skin = SKIN[def.id] ?? '#e8c9a8'
  const trousers = TROUSERS[def.id] ?? '#212f38'
  return (
    <g transform="translate(-0.6 2.6)">
      <rect x="6.6" y="-12.6" width="4.6" height="11" rx="2" fill={trousers} />
      <rect x="6.4" y="-4.4" width="7.4" height="3" rx="1.3" fill={SHOE} />
      <rect x="-5.8" y="-28" width="11.6" height="16.4" rx="4" fill={def.color} />
      <rect x="-5.8" y="-28" width="11.6" height="5" rx="3" fill="#fff" opacity="0.16" />
      <rect x="-4.6" y="-15" width="15.8" height="5.2" rx="2.5" fill={trousers} />
      <SideHead id={def.id} />
      <path d="M-0.6 -23.4 L0.8 -17.4 L8 -16.6" fill="none" stroke={def.color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-0.6 -23.4 L0.8 -17.4 L8 -16.6" fill="none" stroke="#000" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" opacity="0.2" />
      <circle cx="9.6" cy="-16.4" r="2" fill={skin} />
    </g>
  )
}

/**
 * At work, from behind: arms out to the keyboard either side of the head, the
 * right hand going across to the mouse now and then. The screen is in plain
 * view above.
 */
function TypingFigure({ def }: { def: AgentDef }) {
  const skin = SKIN[def.id] ?? '#e8c9a8'
  const hair = HAIR_COLOR[def.id] ?? '#2b2118'
  const forearm = (side: 1 | -1) => (
    <>
      <path d={`M${side * 12.4} -25.4 L${side * 7.8} -41.4`} stroke={def.color} strokeWidth="4" strokeLinecap="round" />
      <path d={`M${side * 12.4} -25.4 L${side * 7.8} -41.4`} stroke="#000" strokeWidth="4" strokeLinecap="round" opacity="0.14" />
      <ellipse cx={side * 7.1} cy="-43.6" rx="1.9" ry="2.3" fill={skin} />
    </>
  )
  return (
    <g transform="translate(0 3)">
      <g className="tp__arm tp__arm--l">{forearm(-1)}</g>
      <g className="tp__mouse">
        <g className="tp__arm tp__arm--r">{forearm(1)}</g>
      </g>
      <path d="M-8 -24.6 L-12.4 -25 M8 -24.6 L12.4 -25" stroke={def.color} strokeWidth="4.6" strokeLinecap="round" />
      <rect x="-9" y="-28" width="18" height="17" rx="4" fill={def.color} />
      <rect x="-9" y="-28" width="18" height="5" rx="3" fill="#fff" opacity="0.14" />
      <g className="tp__head">
        <rect x="-3" y="-31" width="6" height="4.4" fill={skin} />
        <rect x="-6.5" y="-42" width="13" height="13.5" rx="4" fill={skin} />
        <path d={HAIR[def.id] ?? HAIR.default} fill={hair} />
        <rect x="-6.6" y="-41" width="13.2" height="9.6" rx="3.4" fill={hair} />
      </g>
    </g>
  )
}

/** Seen from the side, facing right, mid-stride. Only ever drawn walking. */
function SideFigure({ def }: { def: AgentDef }) {
  const skin = SKIN[def.id] ?? '#e8c9a8'
  const trousers = TROUSERS[def.id] ?? '#212f38'
  return (
    <g className="ch__turn">
      <g className="sd__body">
        <SideArm far color={shade(def.color)} skin={shade(skin)} />
        <SideLeg far color={shade(trousers)} />
        <SideLeg color={trousers} />

        <rect x="-5.8" y="-28" width="11.6" height="17" rx="4" fill={def.color} />
        <rect x="-5.8" y="-28" width="11.6" height="5" rx="3" fill="#fff" opacity="0.16" />
        <rect x="-5.8" y="-14.5" width="11.6" height="2.6" fill="#000" opacity="0.22" />

        <g className="sd__head">
          <SideHead id={def.id} />
        </g>

        <SideArm color={def.color} skin={skin} />
      </g>
    </g>
  )
}

function SideLeg({ color, far = false }: { color: string; far?: boolean }) {
  return (
    <g transform="translate(0 -13.4)">
      <g className="sd__thigh" data-far={far}>
        <rect x="-2.6" y="-1" width="5.2" height="8.8" rx="2.3" style={{ fill: color }} />
        <g transform="translate(0 6.4)">
          <g className="sd__shin" data-far={far}>
            <rect x="-2.2" y="-0.8" width="4.4" height="7.4" rx="1.9" style={{ fill: color }} />
            <rect x="-2.5" y="4.2" width="7.4" height="3" rx="1.3" fill={SHOE} />
          </g>
        </g>
      </g>
    </g>
  )
}

function SideArm({ color, skin, far = false }: { color: string; skin: string; far?: boolean }) {
  return (
    <g transform="translate(-0.4 -25)">
      <g className="sd__arm" data-far={far}>
        <rect x="-2" y="-1.4" width="4" height="8.2" rx="2" style={{ fill: color }} />
        {far ? null : <rect x="-2" y="-1.4" width="4" height="8.2" rx="2" fill="#000" opacity="0.2" />}
        <g transform="translate(0 5.8)">
          <g className="sd__forearm" data-far={far}>
            <rect x="-1.8" y="-0.8" width="3.6" height="6.6" rx="1.8" style={{ fill: color }} />
            {far ? null : <rect x="-1.8" y="-0.8" width="3.6" height="6.6" rx="1.8" fill="#000" opacity="0.2" />}
            <circle cy="6.6" r="2" style={{ fill: skin }} />
          </g>
        </g>
      </g>
    </g>
  )
}
