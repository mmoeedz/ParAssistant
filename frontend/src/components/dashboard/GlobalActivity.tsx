import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Activity, ArrowRight, Check, TriangleAlert } from 'lucide-react'
import { useSession } from '@/store/session'
import { AGENTS } from '@/types/agents'
import { useTick } from './LeftColumn'
import { PLACES, VIEW, homePlace, landDots, project, route, sunlight } from './worldmap'
import './globalActivity.css'

/** The seven who do the work. The Core hands it out, so it is not one of them. */
const TEAM = AGENTS.filter((a) => a.id !== 'paradox')
const HOME = homePlace()

/** How long a working agent stays on one of its places before the next. */
const STAY_MS = 3400
/** The little request chart: how many bars, and how long each one covers. */
const BARS = 9
const BAR_MS = 5000

/* ---------------------------------------------------------------- land -- */

const SHADES = 6

/** Land dots, brighter where it is day. Drawn once a minute, as a few paths. */
const Land = memo(function Land({ minute }: { minute: number }) {
  const { shades, towns } = useMemo(() => {
    const sun = sunlight(new Date(minute * 60_000))
    const shades = Array.from({ length: SHADES }, () => '')
    let towns = ''
    for (const d of landDots()) {
      const light = sun(d.lon, d.lat)
      const dot = `M${d.x.toFixed(2)} ${d.y.toFixed(2)}h.01`
      // Dawn and dusk are a band about twenty degrees wide, not a hard edge.
      const level = Math.min(1, Math.max(0, (light + 0.12) / 0.34))
      if (d.town && light < -0.08) towns += dot
      else shades[Math.round(level * (SHADES - 1))] += dot
    }
    return { shades, towns }
  }, [minute])
  return (
    <>
      {shades.map((d, i) => <path key={i} d={d} className="ga__land" style={{ opacity: 0.17 + (0.45 * i) / (SHADES - 1) }} />)}
      <path d={towns} className="ga__land ga__land--town" />
    </>
  )
})

const BOX = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`

/** The faint lines of the globe. They run on past the map, so a very wide panel is never blank at the sides. */
const GRID = [
  ...[60, 30, 0, -30].map((lat) => `M-400 ${project(0, lat).y}H520`),
  ...Array.from({ length: 47 }, (_, i) => `M${i * 20 - 400} -20V70`),
].join('')

/* --------------------------------------------------------------- panel -- */

/** Requests in each of the last few five-second spans, newest last. */
function useRecent(total: number): number[] {
  const seen = useRef<{ total: number; at: number[] }>({ total, at: [] })
  useEffect(() => {
    const s = seen.current
    for (let n = s.total; n < total; n += 1) s.at.push(Date.now())
    s.total = total
  }, [total])
  const now = Date.now()
  const at = (seen.current.at = seen.current.at.filter((t) => now - t < BARS * BAR_MS))
  return Array.from({ length: BARS }, (_, i) => at.filter((t) => Math.floor((now - t) / BAR_MS) === BARS - 1 - i).length)
}

export function GlobalActivity() {
  const agents = useSession((s) => s.agents)
  const tasks = useSession((s) => s.tasks)
  const console_ = useSession((s) => s.console)
  const connection = useSession((s) => s.connection)
  const preview = useSession((s) => s.preview)
  const setView = useSession((s) => s.setView)
  const [born] = useState(() => Date.now())
  useTick(STAY_MS / 2)

  const now = Date.now()
  const turn = Math.floor((now - born) / STAY_MS)
  const busy = TEAM.filter((a) => agents[a.id].state !== 'standby')
  const running = tasks.filter((t) => !t.endedAt)
  const errors = console_.filter((l) => l.level === 'error').length
  const requests = Object.values(agents).reduce((sum, a) => sum + a.runs, 0)
  const recent = useRecent(requests)
  const peak = Math.max(1, ...recent)

  const steps = running[0]?.steps ?? []
  const settled = steps.filter((s) => s.status !== 'pending' && s.status !== 'running').length
  const link = preview ? 'Preview' : connection === 'online' ? 'Live' : 'Offline'

  // One working agent is spelled out at a time; the others stay lit behind it.
  const told = busy[turn % Math.max(1, busy.length)]
  const home = project(...HOME)

  return (
    <section className="panel panel--map ga">
      <header className="panel__head">
        <Activity size={14} />
        <span className="section-title">GLOBAL ACTIVITY</span>
        <button type="button" className="panel__action" onClick={() => setView('command')}>
          <span className="live-dot ga__link" data-link={link} data-busy={busy.length > 0} /> {link} <ArrowRight size={11} />
        </button>
      </header>

      <div className="panel__body">
        <div
          className="map ga__map"
          title="Day and night are real, and the white dot is this computer. The agents' places are illustrative; one lights only while its agent is working."
        >
          {/* The land is its own layer, so a moving line never makes its two thousand dots repaint. */}
          <svg viewBox={BOX} className="map__svg ga__earth" aria-hidden="true">
            <path d={GRID} className="ga__grid" />
            <Land minute={Math.floor(now / 60_000)} />
          </svg>
          <svg viewBox={BOX} className="map__svg ga__traffic" role="img"
               aria-label={busy.length ? `Working: ${busy.map((a) => a.role).join(', ')}` : 'No agent is working'}>
            {TEAM.map((a) => {
              const on = agents[a.id].state !== 'standby'
              const places = PLACES[a.id] ?? []
              const at = on ? turn % places.length : 0
              const d = route(HOME, places[at])
              return (
                <g key={a.id} style={{ '--tone': a.color } as CSSProperties} data-on={on} data-told={told?.id === a.id} className="ga__agent">
                  <path d={d} key={`r${at}${on}`} pathLength={100} className="ga__route" />
                  {on ? <path d={d} key={`t${at}`} pathLength={100} className="ga__comet ga__comet--tail" /> : null}
                  {on ? <path d={d} key={`c${at}`} pathLength={100} className="ga__comet" /> : null}
                  {places.map(([lon, lat], i) => {
                    const p = project(lon, lat)
                    const lit = on && i === at
                    return (
                      <g key={i} transform={`translate(${p.x} ${p.y})`} className="ga__pin" data-on={lit}>
                        {lit ? <path d={`M0 0V${-Math.min(6, p.y - 0.6)}`} className="ga__beam" /> : null}
                        {lit ? <circle r="1.5" className="ga__ripple" /> : null}
                        <circle r={lit ? 2.3 : 1.35} className="ga__halo" />
                        <circle r={lit ? 1.05 : 0.6} className="ga__core" />
                        {lit ? <circle r="0.4" fill="#fff" /> : null}
                      </g>
                    )
                  })}
                </g>
              )
            })}

            <g transform={`translate(${home.x} ${home.y})`} className="ga__home">
              <circle r="1.7" className="ga__home-ring" />
              <circle r="0.8" className="ga__home-dot" />
            </g>
          </svg>

          <div className="ga__now" key={told ? `${told.id}${agents[told.id].activity}` : 'rest'} style={told ? ({ '--tone': told.color } as CSSProperties) : undefined}>
            <b>{told ? told.role.replace(/ Agent$/, '') : 'All quiet'}</b>
            <span>{told ? (agents[told.id].activity ?? 'Working') : 'Standing by'}</span>
          </div>
        </div>

        <div className="stats4 ga__stats">
          <Figure value={requests} label="Requests" tone="var(--text)">
            <span className="ga__bars" title="Requests in the last 45 seconds">
              {recent.map((n, i) => <i key={i} data-on={n > 0} style={{ height: n ? `${30 + (70 * n) / peak}%` : undefined }} />)}
            </span>
          </Figure>
          <Figure value={busy.length} label="Active Agents" tone="var(--accent)">
            <span className="ga__pips">
              {TEAM.map((a) => <i key={a.id} title={a.role} data-on={busy.includes(a)} style={{ '--tone': a.color } as CSSProperties} />)}
            </span>
          </Figure>
          <Figure value={running.length} label="Running" tone="var(--warn)">
            <span className="ga__run" title={steps.length ? `${settled} of ${steps.length} steps done` : 'No task is running'}>
              <i style={{ width: `${steps.length ? Math.max(8, (settled / steps.length) * 100) : 0}%` }} />
            </span>
          </Figure>
          <Figure value={errors} label="Errors" tone="var(--danger)">
            <span className="ga__ok" data-bad={errors > 0}>{errors ? <TriangleAlert size={12} /> : <Check size={12} />}</span>
          </Figure>
        </div>
      </div>
    </section>
  )
}

/** A number, and beside it the small picture of what it is made of. */
function Figure({ value, label, tone, children }: { value: number; label: string; tone: string; children: React.ReactNode }) {
  return (
    <div className="stat ga__stat">
      <div className="ga__row">
        <span className="stat__value" style={value ? { color: tone } : { color: 'var(--text-dim)' }}>{value}</span>
        {children}
      </div>
      <div className="stat__label">{label}</div>
    </div>
  )
}
