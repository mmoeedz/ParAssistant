/**
 * The Paradox agent roster.
 *
 * These are not decoration. Each agent owns a real slice of the tool registry,
 * and its state in the UI is derived from tools the backend actually ran — so
 * an agent that lights up is an agent that did something.
 */

import type { Walk } from '@/lib/walk'

export type AgentId = 'paradox' | 'zeno' | 'orion' | 'luna' | 'nova' | 'axel' | 'aria' | 'kai'

export type AgentState =
  | 'standby'
  | 'waking'
  | 'walking'
  | 'working'
  | 'thinking'
  | 'waiting'
  | 'handoff'
  | 'completed'
  | 'blocked'
  | 'error'
  | 'returning'

export interface Station {
  id: string
  label: string
  /** Seat position in the Agent Town coordinate space (1000 x 560). */
  x: number
  y: number
  /** How far the chair rolls up to the desk once turned to it. */
  reach: number
}

export interface AgentDef {
  id: AgentId
  name: string
  role: string
  /** CSS custom property holding this agent's accent. */
  color: string
  station: Station
  /** Where it sits when there is nothing to do. */
  home: { x: number; y: number }
  /** Tool names this agent owns. Empty = the capability is not built yet. */
  tools: string[]
  /** Honest note when the agent has no tools wired up. */
  pending?: string
}

/**
 * Positions are in the Agent Town floor's own coordinates (790 x 350 — the
 * artwork's pixels). A station is where an agent's feet go when it is sitting
 * in its own chair. One agent per station, and one owner per tool: no two
 * agents can ever be sent to the same desk or handed the same job.
 */
export const STATIONS: Record<string, Station> = {
  core: { id: 'core', label: 'Paradox Core', x: 395, y: 200, reach: 0 },
  browser: { id: 'browser', label: 'Browser Station', x: 62, y: 130, reach: 14 },
  files: { id: 'files', label: 'File Room', x: 175, y: 130, reach: 14 },
  vision: { id: 'vision', label: 'Vision Lab', x: 285, y: 130, reach: 14 },
  comms: { id: 'comms', label: 'Comms Station', x: 390, y: 130, reach: 14 },
  computer: { id: 'computer', label: 'Computer Station', x: 482, y: 134, reach: 5 },
  voice: { id: 'voice', label: 'Voice Booth', x: 592, y: 136, reach: 2 },
  research: { id: 'research', label: 'Research Desk', x: 586, y: 244, reach: 1 },
  server: { id: 'server', label: 'Server Room', x: 700, y: 232, reach: 0 },
}

export const AGENTS: AgentDef[] = [
  {
    id: 'paradox',
    name: 'PARADOX',
    role: 'Orchestrator',
    color: 'var(--a-paradox)',
    station: STATIONS.core,
    home: { x: 395, y: 276 },
    tools: [],
  },
  {
    id: 'zeno',
    name: 'ZENO',
    role: 'Computer Agent',
    color: 'var(--a-zeno)',
    station: STATIONS.computer,
    home: { x: 578, y: 292 },
    tools: [
      'launch_app', 'list_windows', 'focus_window', 'window_action',
      'click', 'click_element', 'type_text', 'press_keys', 'scroll', 'drag', 'wait',
    ],
  },
  {
    id: 'nova',
    name: 'NOVA',
    role: 'Vision Agent',
    color: 'var(--a-nova)',
    station: STATIONS.vision,
    home: { x: 212, y: 260 },
    tools: ['observe_screen', 'read_window', 'find_ui_element', 'read_text_on_screen'],
  },
  {
    id: 'axel',
    name: 'AXEL',
    role: 'File & System Agent',
    color: 'var(--a-axel)',
    station: STATIONS.files,
    home: { x: 146, y: 292 },
    tools: [
      'current_selection', 'find_files', 'recent_files', 'read_file', 'write_file', 'open_file',
      'file_operation', 'extract_archive', 'clipboard',
    ],
  },
  {
    id: 'orion',
    name: 'ORION',
    role: 'Browser Agent',
    color: 'var(--a-orion)',
    station: STATIONS.browser,
    home: { x: 72, y: 260 },
    tools: [
      'browser_open', 'browser_navigate', 'browser_read', 'browser_find', 'browser_click',
      'browser_fill', 'browser_tabs', 'browser_scroll', 'browser_upload', 'browser_dialog',
    ],
  },
  {
    id: 'luna',
    name: 'LUNA',
    role: 'Communication Agent',
    color: 'var(--a-luna)',
    station: STATIONS.comms,
    home: { x: 278, y: 292 },
    tools: [
      'whatsapp_open', 'whatsapp_search', 'whatsapp_open_chat', 'whatsapp_read',
      'whatsapp_send', 'whatsapp_send_file', 'whatsapp_send_voice',
      'whatsapp_api_send', 'whatsapp_api_send_template',
    ],
  },
  {
    id: 'aria',
    name: 'ARIA',
    role: 'Voice Agent',
    color: 'var(--a-aria)',
    station: STATIONS.voice,
    home: { x: 648, y: 294 },
    tools: ['speak', 'save_speech', 'volume', 'media'],
  },
  {
    id: 'kai',
    name: 'KAI',
    role: 'Memory & Research',
    color: 'var(--a-kai)',
    station: STATIONS.research,
    home: { x: 722, y: 262 },
    tools: ['remember', 'recall', 'forget'],
  },
]

export const AGENT_BY_ID: Record<AgentId, AgentDef> = Object.fromEntries(
  AGENTS.map((a) => [a.id, a]),
) as Record<AgentId, AgentDef>

/**
 * User-editable overrides on top of the static roster above: a display name
 * and/or a hand-placed desk position, per agent. `AGENTS`/`AGENT_BY_ID` stay
 * the fixed source of truth for everything else (id, tools, colour, home) —
 * these two fields are the only ones a person can actually change from the
 * UI, and only these need a second, mutable layer over the static data.
 */
export interface TownOverrides {
  names: Partial<Record<AgentId, string>>
  stations: Partial<Record<AgentId, { x: number; y: number }>>
}

export const EMPTY_OVERRIDES: TownOverrides = { names: {}, stations: {} }

/** The name to actually show for this agent — its own, unless renamed. */
export function agentName(overrides: TownOverrides, id: AgentId): string {
  return overrides.names[id] ?? AGENT_BY_ID[id].name
}

/**
 * Where this agent's desk actually is — its own station, unless someone has
 * dragged it to a new spot on the Map and saved that. Once saved, this is
 * what the walk state machine sends the agent to, not just what the Map
 * displays: a moved desk is real, not cosmetic.
 */
export function agentStation(overrides: TownOverrides, id: AgentId): Station {
  const custom = overrides.stations[id]
  const base = AGENT_BY_ID[id].station
  return custom ? { ...base, x: custom.x, y: custom.y, reach: 0 } : base
}

const TOOL_OWNER = new Map<string, AgentId>()
for (const agent of AGENTS) {
  for (const tool of agent.tools) TOOL_OWNER.set(tool, agent.id)
}

/** Which agent ran this tool. Unknown tools fall to the orchestrator. */
export function agentForTool(tool: string | undefined): AgentId {
  if (!tool) return 'paradox'
  return TOOL_OWNER.get(tool) ?? 'paradox'
}

export interface AgentRuntime {
  id: AgentId
  state: AgentState
  /** What it is doing, in the user's language. */
  activity: string | null
  /** Where it is standing — or, while it is walking, where it is going. */
  x: number
  y: number
  /** The walk under way, if any. See lib/walk.ts. */
  walk: Walk | null
  atStation: boolean
  /** Short line shown in a speech bubble on wake. */
  says: string | null
  lastActiveAt: number | null
  /** Tool calls this agent has run this session. */
  runs: number
}

export function initialRuntime(): Record<AgentId, AgentRuntime> {
  return Object.fromEntries(
    AGENTS.map((a) => [
      a.id,
      {
        id: a.id,
        state: 'standby' as AgentState,
        activity: null,
        x: a.home.x,
        y: a.home.y,
        atStation: a.id === 'paradox',
        says: null,
        lastActiveAt: null,
        runs: 0,
        walk: null,
      },
    ]),
  ) as Record<AgentId, AgentRuntime>
}

export const WAKE_LINES = [
  'On it.',
  'Got it.',
  'Heading over.',
  'Taking this one.',
  'My turn.',
]
