import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  Brain,
  Check,
  Eye,
  FolderOpen,
  Globe,
  type LucideIcon,
  MessageSquare,
  Mic,
  Monitor,
  Network,
  Plus,
} from 'lucide-react'
import { useSession } from '@/store/session'
import { AGENTS, type AgentDef, type AgentRuntime, type AgentState } from '@/types/agents'
import type { Task } from '@/types/protocol'
import { CoreOrb, type CorePhase } from './CoreOrb'
import { orbitLayout, wire, type Orbit, type Seat } from './orbit'
import './dashboard.css'

/**
 * AGENT NETWORK: the Core is a planet and the seven agents rest on a ring
 * around it. One that is given work leaves the ring, comes in close and
 * connects; when its part is done it goes back to its own place. Where an
 * agent is, and what it says, is read straight from the store, so nothing
 * here moves unless the backend reported that agent as doing something.
 */
const TEAM = AGENTS.filter((a): a is AgentDef & { id: Seat } => a.id !== 'paradox')

const ICONS: Record<Seat, LucideIcon> = {
  orion: Globe,
  zeno: Monitor,
  luna: MessageSquare,
  nova: Eye,
  axel: FolderOpen,
  aria: Mic,
  kai: Brain,
}

/** Kai's full title is twice the length of anybody else's; the tooltip still has it. */
const SHORT: Partial<Record<Seat, string>> = { kai: 'Memory' }

const LIVE: AgentState[] = ['waking', 'walking', 'working', 'thinking', 'handoff']

/** rest: on the ring. work: moving a job along. ask: waiting for the user. bad: it went wrong. */
type Mood = 'rest' | 'work' | 'ask' | 'bad'

function moodOf(state: AgentState): Mood {
  if (LIVE.includes(state)) return 'work'
  if (state === 'waiting') return 'ask'
  if (state === 'error' || state === 'blocked') return 'bad'
  return 'rest'
}

function wordsFor({ state, activity }: AgentRuntime): string {
  if (state === 'completed') return 'Done'
  if (state === 'waiting') return 'Needs your OK'
  if (state === 'blocked') return 'Blocked'
  if (state === 'error') return 'Failed'
  return LIVE.includes(state) ? (activity ?? 'Working') : 'Idle'
}

/**
 * The four words over the planet are not decoration — each maps to a real
 * signal already in the store (see `phase` below and how `learning` is set).
 * "Learn" specifically: the backend records every task to memory in its
 * `finally` block regardless of outcome, so lighting it up right after a task
 * succeeds describes something that is actually happening then.
 */
const PHASE_WORDS = ['THINK', 'COORDINATE', 'EXECUTE', 'LEARN'] as const

const LIVE_TASK: Task['status'][] = ['planning', 'running', 'awaiting_confirmation']

/** Below this many of the panel's own text sizes, the ring stands up and the words go above and below. */
const NARROW = 40

/** Measures the panel, and says when a change was only its size, so nobody "flies" because a window was dragged. */
function useOrbit() {
  const boxRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<{ w: number; h: number; orbit: Orbit } | null>(null)
  const [still, setStill] = useState(true)

  useLayoutEffect(() => {
    const box = boxRef.current
    const head = headRef.current
    if (!box || !head) return
    let timer = 0
    const measure = () => {
      const [w, h] = [box.clientWidth, box.clientHeight]
      if (!w || !h) return
      const text = parseFloat(getComputedStyle(box).fontSize)
      setStill(true)
      setRoom({ w, h, orbit: orbitLayout(w, h, text, head.offsetTop + head.offsetHeight + text * 0.4, w < text * NARROW) })
      clearTimeout(timer)
      timer = window.setTimeout(() => setStill(false), 120)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    observer.observe(head)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [])

  return { boxRef, headRef, room, still }
}

export function AgentNetwork({ style }: { style?: CSSProperties } = {}) {
  const agents = useSession((s) => s.agents)
  const tasks = useSession((s) => s.tasks)
  const activeTaskId = useSession((s) => s.activeTaskId)
  const setView = useSession((s) => s.setView)
  const { boxRef, headRef, room, still } = useOrbit()

  // The request over the Core is only ever one that is genuinely in flight —
  // never the last-known task once it's settled, and never placeholder text.
  const liveTask = tasks.find((t) => t.id === activeTaskId && LIVE_TASK.includes(t.status))
  const engaged = TEAM.some((a) => ['work', 'ask'].includes(moodOf(agents[a.id].state)))

  // ---- phase: which of think / coordinate / execute is true right now ----
  // Priority is deliberate: an agent actually running a tool ("execute") is a
  // stronger signal than the orchestrator's own book-keeping state.
  let phase: CorePhase = 'idle'
  if (engaged) phase = 'executing'
  else if (agents.paradox.state === 'working') phase = 'coordinating'
  else if (agents.paradox.state === 'thinking') phase = 'thinking'

  // ---- learn: a brief window right after the most recent task succeeded ----
  const [learning, setLearning] = useState(false)
  const lastSeenTaskRef = useRef<{ id: string; status: string } | null>(null)
  useEffect(() => {
    const last = tasks[tasks.length - 1]
    if (!last) return
    const prev = lastSeenTaskRef.current
    if (last.status === 'succeeded' && (prev?.id !== last.id || prev.status !== 'succeeded')) {
      setLearning(true)
      const timer = setTimeout(() => setLearning(false), 2600)
      lastSeenTaskRef.current = { id: last.id, status: last.status }
      return () => clearTimeout(timer)
    }
    lastSeenTaskRef.current = { id: last.id, status: last.status }
  }, [tasks])

  // ---- one soft core pulse per task that just succeeded ----
  const [pulseKey, setPulseKey] = useState(0)
  useEffect(() => {
    if (learning) setPulseKey((k) => k + 1)
  }, [learning])

  const phaseIndex = phase === 'thinking' ? 0 : phase === 'coordinating' ? 1
    : phase === 'executing' ? 2 : learning ? 3 : -1
  const stage = (i: number) => (i < phaseIndex ? 'done' : i === phaseIndex ? 'active' : 'pending')

  return (
    <section className="panel net" style={style}>
      <header className="panel__head">
        <Network size={14} />
        <span className="section-title">AGENT NETWORK</span>
        <button type="button" className="panel__action" onClick={() => setView('agents')}
                title="See all agents">
          <Plus size={13} />
        </button>
      </header>

      <div className="orbit" ref={boxRef} data-still={still}>
        {room ? <Sky {...room} phase={phase} pulseKey={pulseKey} agents={agents} /> : null}

        <div className="core__head" ref={headRef}>
          <div className="core__title">PARADOX CORE</div>

          {/* What the Core is working on right now, in the user's own words. */}
          <div className="core__askbox">
            {liveTask ? (
              <div className="core__ask" key={liveTask.id} title={liveTask.goal}>
                <MessageSquare size={11} />
                <span className="core__ask-text">{liveTask.goal}</span>
              </div>
            ) : null}
          </div>

          {/* A stepper, not a caption: the words label the stages and the
              rail under them fills to whichever one is true right now. */}
          <div className="core__steps">
            <div className="core__steps-words">
              {PHASE_WORDS.map((word, i) => (
                <span key={word} className="core__step-word" data-state={stage(i)}>{word}</span>
              ))}
            </div>
            <div className="core__steps-rail">
              <i className="core__rail" />
              <i className="core__rail-fill"
                 style={{ width: `${Math.max(phaseIndex, 0) * (100 / (PHASE_WORDS.length - 1))}%` }} />
              {PHASE_WORDS.map((word, i) => (
                <i key={word} className="core__step-dot" data-state={stage(i)} />
              ))}
            </div>
          </div>
        </div>

        {room ? TEAM.map((agent) => (
          <AgentBadge key={agent.id} def={agent} runtime={agents[agent.id]} orbit={room.orbit} />
        )) : null}

        <span className="core__pill">
          <i className="core__pill-dot" data-on="true" />
          {TEAM.length} AGENTS ONLINE
        </span>
      </div>
    </section>
  )
}

/** Everything that is not an agent: the ring, the planet, and the lines of whoever is working. */
function Sky({ w, h, orbit: o, phase, pulseKey, agents }: {
  w: number
  h: number
  orbit: Orbit
  phase: CorePhase
  pulseKey: number
  agents: Record<string, AgentRuntime>
}) {
  // CoreOrb draws its planet at 47% across and 54% down whatever box it is
  // given, 0.234 of that box's height in radius (see `draw` in CoreOrb.tsx).
  const tall = o.planet / 0.234
  const wide = tall * 1.35
  const ring = (k: number) => (
    <ellipse cx={o.cx} cy={o.cy} rx={o.rx * k} ry={o.ry * k} className="orbit__ring"
             transform={`rotate(${(o.tilt * 180) / Math.PI} ${o.cx} ${o.cy})`} />
  )
  return (
    <>
      <svg className="orbit__layer" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {ring(1)}
        {ring(0.8)}
      </svg>
      <div className="orbit__core" style={{ width: wide, height: tall, left: o.cx - wide * 0.4724, top: o.cy - tall * 0.537 }}>
        <CoreOrb phase={phase} pulseKey={pulseKey} />
      </div>
      <svg className="orbit__layer" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        {TEAM.map((agent) => {
          const mood = moodOf(agents[agent.id].state)
          if (mood === 'rest') return null
          const d = wire(o, agent.id)
          return (
            <g key={agent.id} className="orbit__wire" data-mood={mood} style={{ '--tone': agent.color } as CSSProperties}>
              <path d={d} pathLength={1} />
              {/* A real signal, not decoration: only while this agent is at work. */}
              {mood === 'work' ? (
                <circle r={Math.max(1.6, o.rest * 0.17)}>
                  <animateMotion dur="1.3s" repeatCount="indefinite" path={d} />
                </circle>
              ) : null}
            </g>
          )
        })}
      </svg>
    </>
  )
}

function AgentBadge({ def, runtime, orbit }: { def: AgentDef & { id: Seat }; runtime: AgentRuntime; orbit: Orbit }) {
  const setView = useSession((s) => s.setView)
  const Icon = ICONS[def.id]
  const mood = moodOf(runtime.state)
  const spot = mood === 'rest' ? orbit.home[def.id] : orbit.dock[def.id]
  const size = 2 * (mood === 'rest' ? orbit.rest : orbit.busy)
  const role = def.role.replace(' Agent', '')
  const words = wordsFor(runtime)

  return (
    <button
      type="button"
      className="sat"
      data-mood={mood}
      style={{ '--tone': def.color, '--size': `${size}px`, transform: `translate(${spot.x}px, ${spot.y}px)` } as CSSProperties}
      title={`${role}: ${words}`}
      onClick={() => setView('agents')}
    >
      <span className="sat__badge">
        <Icon />
        {runtime.state === 'completed' ? <i className="sat__mark"><Check strokeWidth={3.5} /></i> : null}
        {mood === 'ask' || mood === 'bad' ? <i className="sat__mark">!</i> : null}
      </span>
      {/* Keyed by side, so the words fade in on the new side instead of jumping across the badge. */}
      <span className="sat__words" key={spot.words} data-side={spot.words} style={{ maxWidth: Math.max(0, spot.room), marginLeft: spot.shift }}>
        <span className="sat__name">{(SHORT[def.id] ?? role).toUpperCase()}</span>
        <span className="sat__state">{words}</span>
      </span>
    </button>
  )
}
