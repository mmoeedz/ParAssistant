/**
 * Preview driver — scripted sample data for designing and reviewing the UI.
 *
 * This module NEVER touches the computer. It exists so the interface can be
 * built and judged before the agent backend is wired up, and the UI marks
 * every preview session with a visible "Preview data" banner so nothing shown
 * here can be mistaken for a real action.
 */
import { uid } from '@/lib/id'
import { WAKE_MS, planWalk } from '@/lib/walk'
import { AGENT_BY_ID, agentForTool } from '@/types/agents'
import type { MediaAction, NowPlaying, ServerEvent, Task } from '@/types/protocol'

type Emit = (event: ServerEvent) => void

interface Beat {
  after: number
  event?: ServerEvent
  /** built at emit time, for events that carry a timestamp */
  make?: () => ServerEvent
  /** pause the script until the user answers the pending confirmation */
  gate?: boolean
}

let timers: ReturnType<typeof setTimeout>[] = []
let pendingResume: ((approved: boolean) => void) | null = null

export function stopPreview() {
  timers.forEach(clearTimeout)
  timers = []
  pendingResume = null
}

export function resolvePreviewConfirmation(approved: boolean) {
  pendingResume?.(approved)
  pendingResume = null
}

/* ----------------------------------------------------------- ambient -- */

/**
 * The panels that are fed by the machine rather than by a task: the gauges,
 * the CPU history behind them, and the headline feed. Preview has to drive
 * these too, or half the dashboard sits empty while the script runs.
 *
 * Kept on its own timer so starting a task (which resets the script) does not
 * stop the gauges.
 */
let ambient: ReturnType<typeof setInterval> | null = null

const GB = 1024 ** 3

const PREVIEW_HEADLINES = [
  { title: 'NVIDIA RTX 5070 prices drop further', source: 'sample', hours: 2 },
  { title: 'OpenAI announces new agent tools', source: 'sample', hours: 4 },
  { title: 'Windows 11 new update released', source: 'sample', hours: 6 },
  { title: 'Samsung Galaxy S25 officially announced', source: 'sample', hours: 6 },
]

/** A slow random walk, so the rings and the sparkline move like real telemetry. */
function drift(value: number, low: number, high: number): number {
  const next = value + (Math.random() - 0.5) * 9
  return Math.min(high, Math.max(low, next))
}

export function startAmbient(emit: Emit) {
  stopAmbient()

  emit({
    type: 'headlines',
    items: PREVIEW_HEADLINES.map((h) => ({
      title: h.title,
      url: '',
      source: h.source,
      publishedAt: Date.now() - h.hours * 3_600_000,
    })),
  })

  let cpu = 18
  let ram = 36
  let gpu = 62
  let vram = 44
  let temp = 56
  const disk = 41

  const tick = () => {
    tickMedia(emit)
    cpu = drift(cpu, 6, 74)
    ram = drift(ram, 28, 62)
    gpu = drift(gpu, 34, 88)
    vram = drift(vram, 36, 58)
    temp = drift(temp, 49, 67)
    emit({
      type: 'system.stats',
      stats: {
        cpu: Math.round(cpu),
        cores: 16,
        memory: { percent: Math.round(ram), usedBytes: ram * 0.32 * GB, totalBytes: 32 * GB },
        disk: { percent: disk, usedBytes: 410 * GB, totalBytes: 1000 * GB },
        processes: 214,
        capturedAt: Date.now(),
        gpu: Math.round(gpu),
        cpuTempC: Math.round(temp * 10) / 10,
        vram: { percent: vram, usedBytes: vram * 0.12 * GB, totalBytes: 12 * GB },
      },
    })
  }

  tick()
  ambient = setInterval(tick, 1200)
}

export function stopAmbient() {
  if (ambient) clearInterval(ambient)
  ambient = null
}

/* ------------------------------------------------------- preview player -- */

/**
 * A scripted now-playing bar, so the player can be seen without the agent
 * running. The real one reads the Windows media session; this one is obviously
 * sample data, like the rest of preview mode.
 */
function cover(from: string, to: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/>` +
    `</linearGradient></defs><rect width="120" height="120" fill="url(#g)"/>` +
    `<circle cx="60" cy="60" r="26" fill="rgba(0,0,0,0.35)"/>` +
    `<circle cx="60" cy="60" r="7" fill="rgba(255,255,255,0.8)"/></svg>`
  return `data:image/svg+xml;base64,${btoa(svg)}`
}

const TRACKS = [
  { title: 'Midnight Protocol', artist: 'Sample Artist', album: 'Preview', duration: 214,
    art: cover('#0f5f6d', '#123a55') },
  { title: 'Quiet Machines', artist: 'Sample Artist', album: 'Preview', duration: 187,
    art: cover('#6d3f5f', '#2a1f45') },
  { title: 'Long Way Round', artist: 'Another Sample', album: 'Preview', duration: 256,
    art: cover('#6d5a2a', '#3a2a12') },
]

let trackIndex = 0
let position = 42
let playing = true

function nowPlaying(): NowPlaying {
  const track = TRACKS[trackIndex]
  return {
    key: `${track.title}␟${track.artist}`,
    title: track.title,
    artist: track.artist,
    album: track.album,
    app: 'Preview',
    status: playing ? 'playing' : 'paused',
    advancing: playing,
    position,
    positionAge: 0,
    rate: 1,
    duration: track.duration,
    art: track.art,
    can: { play: true, next: true, previous: true, stop: true, seek: true },
  }
}

function tickMedia(emit: Emit) {
  if (playing) {
    position += 1.2
    if (position >= TRACKS[trackIndex].duration) {
      trackIndex = (trackIndex + 1) % TRACKS.length
      position = 0
    }
  }
  emit({ type: 'media', media: nowPlaying() })
}

/** Transport buttons in preview drive the scripted track, nothing else. */
export function previewMedia(action: MediaAction, emit: Emit) {
  if (action === 'toggle') playing = !playing
  if (action === 'stop') {
    playing = false
    position = 0
  }
  if (action === 'next') {
    trackIndex = (trackIndex + 1) % TRACKS.length
    position = 0
  }
  if (action === 'previous') {
    if (position > 4) position = 0
    else {
      trackIndex = (trackIndex - 1 + TRACKS.length) % TRACKS.length
      position = 0
    }
  }
  emit({ type: 'media', media: nowPlaying() })
}

/** Scrubbing the timeline in preview jumps the scripted track, nothing else. */
export function previewSeek(positionSeconds: number, emit: Emit) {
  position = Math.max(0, Math.min(TRACKS[trackIndex].duration, positionSeconds))
  emit({ type: 'media', media: nowPlaying() })
}

export function runPreview(prompt: string, emit: Emit) {
  stopPreview()
  const script = pickScript(prompt)
  const taskId = uid('task')
  const task: Task = {
    id: taskId,
    goal: prompt,
    status: 'planning',
    statusLine: 'Working out how',
    steps: [],
    startedAt: Date.now(),
  }

  const beats: Beat[] = [{ after: 220, event: { type: 'task.start', task } }]
  let clock = 220

  // Working together, everyone gets time for the longest walk and the queue.
  const span = Math.max(...script.steps.map((s) => s.ms)) + QUEUE_MS
  const first = clock + 480

  script.steps.forEach((s, i) => {
    const id = uid('step')
    clock = script.together ? first + i * 60 : clock + 480
    beats.push({
      after: clock,
      event: { type: 'task.step', taskId, step: { id, label: s.label, status: 'running', tool: s.tool } },
    })
    if (i === 0) {
      beats.push({
        after: clock + 40,
        event: { type: 'task.update', taskId, patch: { status: 'running', statusLine: script.statusLine } },
      })
    }
    clock += script.together ? span : s.ms
    beats.push({
      after: clock,
      event: {
        type: 'task.step',
        taskId,
        step: { id, label: s.done, status: 'done', tool: s.tool, evidence: s.evidence },
      },
    })
    if (s.observe) {
      beats.push({
        after: clock + 60,
        event: {
          type: 'observation',
          observation: {
            id: uid('obs'),
            activeWindow: s.observe,
            method: s.method ?? 'uia',
            capturedAt: Date.now(),
          },
        },
      })
    }
  })

  if (script.confirm) {
    clock += 320
    const confirm = script.confirm
    beats.push({
      after: clock,
      event: {
        type: 'task.update',
        taskId,
        patch: { status: 'awaiting_confirmation', statusLine: 'Waiting for you' },
      },
    })
    beats.push({
      after: clock + 60,
      event: { type: 'confirm.request', request: { ...confirm, id: uid('req'), createdAt: Date.now() } },
    })
    beats.push({ after: clock + 80, gate: true })
  }

  // Beats after the gate are scheduled relative to the answer.
  const tail: Beat[] = []
  let tailClock = 0
  script.after.forEach((s) => {
    const id = uid('step')
    tailClock += 380
    tail.push({
      after: tailClock,
      event: { type: 'task.step', taskId, step: { id, label: s.label, status: 'running', tool: s.tool } },
    })
    tailClock += s.ms
    tail.push({
      after: tailClock,
      event: {
        type: 'task.step',
        taskId,
        step: { id, label: s.done, status: 'done', tool: s.tool, evidence: s.evidence },
      },
    })
  })
  tailClock += 260
  tail.push({
    after: tailClock,
    make: () => ({
      type: 'task.update',
      taskId,
      patch: {
        status: 'succeeded',
        statusLine: 'Verified',
        summary: script.summary,
        endedAt: Date.now(),
      },
    }),
  })
  tail.push({
    after: tailClock + 60,
    event: {
      type: 'message',
      message: {
        id: uid('msg'),
        role: 'assistant',
        text: script.reply,
        createdAt: Date.now(),
        source: 'text',
        taskId,
      },
    },
  })

  const schedule = (list: Beat[], offset = 0) => {
    list.forEach((beat) => {
      if (beat.gate) {
        timers.push(
          setTimeout(() => {
            pendingResume = (approved) => {
              if (!approved) {
                emit({
                  type: 'task.update',
                  taskId,
                  patch: { status: 'cancelled', statusLine: 'Cancelled', endedAt: Date.now() },
                })
                emit({
                  type: 'message',
                  message: {
                    id: uid('msg'),
                    role: 'assistant',
                    text: 'Left it alone.',
                    createdAt: Date.now(),
                    source: 'text',
                    taskId,
                  },
                })
                return
              }
              schedule(tail)
            }
          }, beat.after + offset),
        )
        return
      }
      const build = beat.make ?? (beat.event ? () => beat.event as ServerEvent : null)
      if (!build) return
      timers.push(setTimeout(() => emit(build()), beat.after + offset))
    })
  }

  schedule(beats)
  if (!script.confirm) schedule(tail, clock)
}

/* ------------------------------------------------------------- scripts -- */

/** What waiting for a place in the queue can add to a walk. */
const QUEUE_MS = 2600

/**
 * Long enough for whoever owns this tool to walk to its desk, sit down and be
 * seen working. A real tool takes as long as it takes; this is a sample.
 */
function walkAndWork(tool: string): number {
  const { home, station } = AGENT_BY_ID[agentForTool(tool)]
  return WAKE_MS + (planWalk(home, station, true)?.ms ?? 0) + 3600
}

interface ScriptStep {
  label: string
  done: string
  tool: string
  ms: number
  evidence?: string
  observe?: string
  method?: 'uia' | 'ocr' | 'vision' | 'dom'
}

interface Script {
  statusLine: string
  steps: ScriptStep[]
  /** Every step at once, each by its own agent, instead of one after another. */
  together?: boolean
  confirm?: Omit<import('@/types/protocol').ConfirmationRequest, 'id' | 'createdAt'>
  after: ScriptStep[]
  summary: string
  reply: string
}

const whatsappScript: Script = {
  statusLine: 'Sending to Ahmed',
  steps: [
    {
      label: 'Locating the screenshot',
      done: 'Located the screenshot',
      tool: 'recent_files',
      ms: walkAndWork('recent_files'),
      evidence: 'Screenshot 2026-09-07 171204.png · 1.4 MB · 2 min ago',
    },
    {
      label: 'Opening WhatsApp',
      done: 'Opened WhatsApp',
      tool: 'whatsapp_open',
      ms: walkAndWork('whatsapp_open'),
      evidence: 'active window: WhatsApp',
      observe: 'WhatsApp',
    },
    {
      label: 'Finding Ahmed',
      done: 'Found Ahmed',
      tool: 'whatsapp_open_chat',
      ms: 1500,
      evidence: 'one match in contacts: Ahmed Raza',
      observe: 'WhatsApp — Ahmed Raza',
    },
    {
      label: 'Attaching the screenshot',
      done: 'Attached the screenshot',
      tool: 'whatsapp_send_file',
      ms: 1500,
      evidence: 'preview shows 1 image ready to send',
    },
  ],
  confirm: {
    tier: 'sensitive',
    category: 'send_messages',
    title: 'Click "Send" in WhatsApp?',
    detail: "I'll explain it tonight",
    tool: 'whatsapp_send_file',
    params: {
      Control: 'Send (Button)',
      Contact: 'Ahmed Raza (+92 300 •••4417)',
      Attachment: 'Screenshot 2026-09-07 171204.png',
      Message: "I'll explain it tonight",
    },
  },
  after: [
    {
      label: 'Sending',
      done: 'Sent',
      tool: 'whatsapp_send_file',
      ms: 1600,
      evidence: 'message shows a delivered tick in the thread',
    },
  ],
  summary: 'Screenshot and message delivered to Ahmed Raza.',
  reply: 'Done. Sent the screenshot with the note.',
}

/**
 * One job per agent, and one agent per job. Each of these belongs to exactly
 * one specialist, because each tool does (see types/agents.ts).
 */
interface Job extends ScriptStep {
  /** Words in a request that make it this agent's. */
  words: RegExp
  reply: string
}

const JOBS: Job[] = [
  {
    words: /price|search|google|browser|website|web|news|chrome|look up|online/,
    label: 'Comparing prices in the browser',
    done: 'Compared prices in the browser',
    tool: 'browser_read',
    ms: walkAndWork('browser_read'),
    evidence: '3 shops read, cheapest noted',
    reply: 'Orion compared the prices and noted the cheapest one.',
  },
  {
    words: /file|folder|download|zip|tidy|organi[sz]e|document/,
    label: 'Tidying the Downloads folder',
    done: 'Tidied the Downloads folder',
    tool: 'file_operation',
    ms: walkAndWork('file_operation'),
    evidence: '18 files sorted into 4 folders',
    reply: 'Axel sorted the Downloads folder.',
  },
  {
    words: /screen|see|look at|read this|what is this|window/,
    label: 'Reading what is on the screen',
    done: 'Read what is on the screen',
    tool: 'read_text_on_screen',
    ms: walkAndWork('read_text_on_screen'),
    evidence: 'invoice in view, total found',
    reply: 'Nova read the screen and found the total.',
  },
  {
    words: /whatsapp|message|chat|reply/,
    label: 'Checking new WhatsApp messages',
    done: 'Checked new WhatsApp messages',
    tool: 'whatsapp_read',
    ms: walkAndWork('whatsapp_read'),
    evidence: '2 unread chats',
    reply: 'Luna checked WhatsApp: two chats are unread.',
  },
  {
    words: /open|launch|start|app|close|click|type/,
    label: 'Opening the project in VS Code',
    done: 'Opened the project in VS Code',
    tool: 'launch_app',
    ms: walkAndWork('launch_app'),
    evidence: 'active window: Visual Studio Code',
    reply: 'Zeno opened the project.',
  },
  {
    words: /music|volume|play|say|speak|aloud|voice|song/,
    label: 'Reading the summary aloud',
    done: 'Read the summary aloud',
    tool: 'speak',
    ms: walkAndWork('speak'),
    evidence: '14 seconds spoken',
    reply: 'Aria read it out.',
  },
  {
    words: /remember|recall|note|memory|remind|forget/,
    label: 'Saving the cheapest price to memory',
    done: 'Saved the cheapest price to memory',
    tool: 'remember',
    ms: walkAndWork('remember'),
    evidence: '1 new fact stored',
    reply: 'Kai saved it to memory.',
  },
]

function soloScript(job: Job): Script {
  return { statusLine: job.label, steps: [job], after: [], summary: job.done, reply: `${job.reply} (Preview data - nothing on this computer was touched.)` }
}

/** All seven at once: out in a queue, each to its own desk, and home again. */
const rollCall: Script = {
  statusLine: 'One job each',
  steps: JOBS,
  together: true,
  after: [],
  summary: 'Seven jobs, seven agents.',
  reply: 'All seven jobs are done, one agent on each. (Preview data - nothing on this computer was touched.)',
}

export const ROLL_CALL = 'Give every agent its own job'

function pickScript(prompt: string): Script {
  const p = prompt.toLowerCase()
  if (prompt === ROLL_CALL || /every agent|everyone|all agents|each agent/.test(p)) return rollCall
  if (p.includes('ahmed') || p.includes('send')) return whatsappScript
  // Memory first: "remember this price" is Kai's job, not a price search.
  const order = [JOBS[6], ...JOBS.slice(0, 6)]
  return soloScript(order.find((job) => job.words.test(p)) ?? JOBS[4])
}
