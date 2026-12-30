import { memo } from 'react'
import { DOORS, ROOM_LANE_Y } from '@/lib/walk'
import { AGENTS, type AgentDef } from '@/types/agents'
import { EmptyChair, Keyboard, Monitor, Tower } from './Workstation'

/**
 * Agent Town's floor, drawn from scratch in the room's own coordinates
 * (790 wide, 350 deep at its natural shape, deeper when the panel is taller).
 *
 * Same office as ever: four booths and two desks along the top wall, a
 * corridor, two rooms under it. Everything is lit from the ceiling, so each
 * piece has a bright top, a darker front and a shadow on the tiles.
 *
 * `lit` names the stations whose owner is sitting at them and working right
 * now. Those screens and light strips come up; the rest stay on standby. The
 * floor never lights a desk on its own.
 */

const C = {
  void: '#070708',
  ink: '#0e0e11',
  wall: '#1b1b20',
  screen: '#0e1014',
  panel: '#3b3b43',
  panelLit: '#5a5a64',
  edge: '#9a9aa3',
  paper: '#c9c9cf',
  glass: '#56606b',
  orange: '#c8703a',
  red: '#8c2f34',
  leather: '#6b4a30',
  green: '#4ea548',
} as const

/** The drawing's natural height; the rooms stretch from here. */
export const FLOOR_BASE_H = 350

const OWNER = Object.fromEntries(AGENTS.map((a) => [a.station.id, a])) as Record<string, AgentDef>
const toneOf = (station: string) => OWNER[station]?.color ?? C.edge

/** The four booths on the top wall, and whose each one is. */
const BOOTHS = [
  { id: 'browser', x: 62 },
  { id: 'files', x: 175 },
  { id: 'vision', x: 285 },
  { id: 'comms', x: 390 },
]

export const TownFloor = memo(function TownFloor({
  height = FLOOR_BASE_H,
  lit = '',
  chairs = true,
}: {
  height?: number
  /** Station ids being worked at, space separated. */
  lit?: string
  /** Off where the chairs are drawn with the people, who turn them. */
  chairs?: boolean
}) {
  const h = Math.max(300, height)
  // top of the counter that runs along the bottom wall
  const b = h - 20
  const roomH = b - 152
  const on = new Set(lit.split(' '))
  // On a very wide panel the room is too shallow for a row of furniture below
  // where the agents stand, so it moves to the clear side instead of over them.
  const shallow = h < 388
  const aid = shallow ? { x: 398, y: b - 66 } : { x: 62, y: b - 94 }
  const table = shallow ? { x: 298, y: b - 64 } : { x: 148, y: b - 68 }

  return (
    <g className="floor" aria-hidden="true" stroke={C.ink} strokeWidth="0">
      <Defs />

      {/* ------------------------------------------------------- structure -- */}
      <rect width="790" height={h} fill={C.void} />

      {/* top band: the booth row */}
      <rect y="12" width="790" height="121" fill="url(#ftTile)" />
      <rect y="12" width="790" height="121" fill="url(#ftBandSheen)" />
      {[62, 175, 285, 390, 482, 592, 734].map((x) => (
        <ellipse key={x} cx={x} cy="112" rx="66" ry="26" fill="url(#ftPool)" />
      ))}
      <rect width="790" height="13" fill="url(#ftWall)" />
      <rect y="12" width="790" height="1" fill="#000" opacity="0.7" />
      <rect y="13" width="790" height="12" fill="url(#ftUnderWall)" />
      <rect width="790" height="1.4" fill={C.edge} opacity="0.22" />
      <rect width="150" height="2" fill="#2aa5b5" opacity="0.6" />

      {/* the corridor between the booths and the rooms */}
      <rect y="133" width="790" height="19" fill="url(#ftCorridor)" />
      <rect y="133" width="790" height="1" fill={C.edge} opacity="0.3" />
      <rect y="134" width="790" height="3" fill="url(#ftStripDown)" />
      <rect y="151" width="790" height="1" fill="#000" opacity="0.7" />
      {Array.from({ length: 20 }).map((_, i) => (
        <rect key={i} x={14 + i * 40} y="142" width="12" height="1.4" rx="0.7" fill="#fff" opacity="0.09" />
      ))}

      {/* the two rooms — these stretch to fill the panel */}
      <Room x={30} w={420} h={roomH} pools={[[120, 236], [330, 236]]} />
      <Room x={487} w={303} h={roomH} pools={[[566, 240], [710, 240]]} />

      {/* outer wall and the divider between the rooms */}
      <rect y="152" width="30" height={h - 152} fill={C.void} />
      <rect x="25" y="152" width="5" height={h - 152} fill="url(#ftPost)" />
      <Hall h={roomH} />

      {/* the way through: where agents actually walk (see lib/walk.ts) */}
      <Walkway d={`M72 ${ROOM_LANE_Y} H${DOORS.studio.x} V186 M${DOORS.lounge.x} ${ROOM_LANE_Y} V186`} />
      <Walkway d={`M722 ${ROOM_LANE_Y} H${DOORS.hall.x} V186`} />
      <Doorway x={DOORS.lounge.x} />
      <Doorway x={DOORS.studio.x} />

      {/* rugs under the two sitting areas */}
      <Rug x={48} y={240} w={262} h={64} />
      <Rug x={600} y={240} w={150} h={64} />

      {/* everyone's own spot on the floor, in their own colour */}
      {AGENTS.filter((a) => a.id !== 'paradox').map((a) => (
        <g key={a.id} transform={`translate(${a.home.x} ${a.home.y + 1})`}>
          <ellipse rx="19" ry="6.4" fill={a.color} opacity="0.09" />
          <ellipse rx="19" ry="6.4" fill="none" stroke={a.color} strokeWidth="0.9" opacity="0.38" />
        </g>
      ))}

      {/* ---------------------------------------------------- top-wall row -- */}
      {BOOTHS.map((booth) => (
        <Booth key={booth.id} id={booth.id} x={booth.x} lit={on.has(booth.id)} chairs={chairs} />
      ))}
      <ComputerDesk lit={on.has('computer')} chairs={chairs} />
      <VoiceDesk lit={on.has('voice')} chairs={chairs} />

      {/* wall screen */}
      <g strokeWidth="1.2">
        <rect x="596" y="4" width="62" height="42" rx="3" fill={C.screen} stroke={C.panelLit} />
        <rect x="599" y="7" width="56" height="17" rx="1.5" fill="url(#ftOrange)" opacity="0.8" stroke="none" />
        <path d="M603 20 l7 -5 l6 3 l8 -7 l7 4 l8 -6 l12 5" fill="none" stroke="#ffe3c2" strokeWidth="1.3" opacity="0.85" />
        <g stroke="none" fill={C.edge}>
          <rect x="600" y="28" width="30" height="2.4" rx="1" opacity="0.55" />
          <rect x="600" y="33" width="24" height="2.4" rx="1" opacity="0.32" />
          <rect x="600" y="38" width="28" height="2.4" rx="1" opacity="0.32" />
          {[7, 11, 5, 9, 12].map((v, i) => (
            <rect key={i} x={635 + i * 4} y={41 - v} width="2.6" height={v} rx="0.6" opacity="0.5" />
          ))}
        </g>
        <path d="M596 46 h62 l5 8 h-72 z" fill="url(#ftScreenSpill)" stroke="none" />
      </g>

      <WaitingCorner />

      {/* --------------------------------------------------------- left room -- */}
      {/* whiteboard */}
      <rect x="49" y="154" width="60" height="20" rx="1.6" fill={C.panelLit} />
      <rect x="51" y="156" width="56" height="15" rx="0.8" fill="#d4d4da" />
      <path d="M55 160 h20 M55 163.5 h30 M55 167 h14" stroke="#4b5563" strokeWidth="1" opacity="0.7" />
      <path d="M88 167 l4 -5 l4 3 l6 -6" fill="none" stroke={C.orange} strokeWidth="1.2" />
      <rect x="62" y="172" width="16" height="1.6" rx="0.8" fill={C.ink} />

      <Vending x={267} y={157} w={40} h={40} />
      {/* hung either side of the doorway */}
      <Picture x={315} y={156} w={28} h={21} art="hills" />
      <Picture x={391} y={156} w={28} h={21} art="planet" />
      <Picture x={420} y={156} w={28} h={21} art="lines" />

      <Sofa x={47} y={186} />
      <Plant x={135} y={228} s={1.35} />
      <Armchair x={190} y={192} />
      <Pedestal x={201} y={214} />
      <WaterCooler x={236} y={172} />

      {/* paper-strewn desk */}
      <Block x={306} y={188} w={46} h={33} front={12} top="url(#ftMetal)" face="#26262c" />
      <Sheet x={311} y={191} w={14} h={11} />
      <Sheet x={320} y={193} w={14} h={11} r={8} />
      <rect x="338" y="192" width="9" height="7" rx="1" fill={C.ink} />
      <rect x="339" y="193" width="7" height="3" rx="0.6" fill={C.glass} />
      <rect x="326" y="213" width="8" height="1.4" rx="0.7" fill={C.edge} opacity="0.6" />

      {/* wooden table with the first-aid box */}
      <Block x={aid.x} y={aid.y} w={50} h={48} front={13} top="url(#ftWood)" face="url(#ftWoodFace)" legs />
      <g transform={`translate(${aid.x} ${aid.y})`}>
        <rect x="9" y="4" width="32" height="24" rx="3" fill="#8f8f98" stroke={C.ink} strokeWidth="1.2" />
        <rect x="9.6" y="4.6" width="30.8" height="16" rx="2.4" fill="#dcdce1" />
        <rect x="20" y="1.6" width="10" height="3" rx="1.4" fill={C.panel} />
        <rect x="23" y="6" width="4" height="12" rx="0.6" fill="#c0373e" />
        <rect x="19" y="10" width="12" height="4" rx="0.6" fill="#c0373e" />
      </g>

      {/* low table with papers, and a planter */}
      <Block x={table.x} y={table.y} w={52} h={34} front={10} top="url(#ftMetal)" face="#26262c" legs />
      <Sheet x={table.x + 7} y={table.y + 4} w={18} h={12} r={-6} />
      <rect x={table.x + 28} y={table.y + 5} width="9" height="6" rx="1" fill={toneOf('files')} opacity="0.55" />
      {shallow ? null : (
        <>
          <Block x={191} y={b - 72} w={40} h={32} front={17} top="#2a2a30" face="url(#ftPot)" />
          <Plant x={211} y={b - 66} s={1.15} pot={false} />
        </>
      )}

      <Copier x={shallow ? 353 : 347} y={b - (shallow ? 66 : 82)} />

      {/* odds and ends */}
      <Block x={261} y={226} w={32} h={24} front={9} top="#a07c52" face="#7a5c3b" />
      <rect x="275" y="226" width="4.6" height="24" fill="#c7a679" opacity="0.6" />
      {shallow ? null : (
        <>
          <Block x={299} y={b - 46} w={36} h={28} front={13} top="#3a3a42" face="#26262c" />
          <path d={`M304 ${b - 26} h26 M304 ${b - 22} h26`} stroke={C.edge} strokeWidth="0.8" opacity="0.28" />
        </>
      )}
      <Plant x={398} y={222} s={0.95} />

      {/* -------------------------------------------------------- right room -- */}
      <ServerWall lit={on.has('research')} />
      <Vending x={607} y={157} w={44} h={56} />
      <DisplayCounter x={655} y={178} />
      <ToolRack x={726} y={172} />
      <ResearchDesk lit={on.has('research')} chairs={chairs} />

      <ScannerBed x={495} y={b - 66} />
      <WoodChair x={586} y={b - 25} big />
      {shallow ? null : (
        <>
          <Block x={639} y={b - 70} w={46} h={33} front={12} top="url(#ftMetal)" face="#26262c" legs />
          <rect x="645" y={b - 67} width="22" height="13" rx="1.6" fill={C.ink} />
          <rect x="646.4" y={b - 65.6} width="19.2" height="9" rx="1" fill="url(#ftGlass)" />
          <ellipse cx="676" cy={b - 60} rx="3" ry="2.2" fill="#d4d4da" />
        </>
      )}
      <Plant x={512} y={236} s={1} />

      {/* beanbag */}
      <ellipse cx="750" cy="255" rx="16" ry="4" fill="url(#ftShadow)" />
      <path d="M736 250 q-2 -20 13 -23 q15 2 14 23 q-1 5 -13 5 q-13 0 -14 -5 z" fill="url(#ftLeather)" stroke={C.ink} strokeWidth="1.2" />
      <path d="M741 238 q8 -7 17 -2" fill="none" stroke="#fff" strokeWidth="1.6" opacity="0.16" strokeLinecap="round" />

      {/* ------------------------------------------------------- bottom wall -- */}
      <rect y={b} width="790" height="20" fill="url(#ftCounter)" />
      <rect y={b} width="790" height="1.6" fill={C.edge} opacity="0.55" />
      <rect y={b + 6} width="790" height="1" fill="#000" opacity="0.5" />
      <rect y={b + 16} width="790" height="4" fill={C.void} opacity="0.6" />
      {Array.from({ length: 16 }).map((_, i) => (
        <g key={i}>
          <rect x={4 + i * 50} y={b + 7} width="0.8" height="9" fill="#000" opacity="0.5" />
          <rect x={20 + i * 50} y={b + 10} width="18" height="1.6" rx="0.8" fill={C.edge} opacity="0.34" />
        </g>
      ))}
      <rect y={b - 9} width="450" x="30" height="9" fill="url(#ftOverCounter)" />
      <rect y={b - 9} width="303" x="487" height="9" fill="url(#ftOverCounter)" />

      {[96, 128, 160, 236].map((x) => (
        <Bush key={x} x={x} y={b - 10} />
      ))}
      <Bush x={44} y={b - 24} s={1.2} />
      <Plant x={44} y={b} s={1.2} />

      {/* the big planter in the corner */}
      <ellipse cx="732" cy={b + 11} rx="34" ry="6" fill="url(#ftShadow)" />
      <path d={`M705 ${b - 18} h54 l-4 26 q-23 8 -46 0 z`} fill="url(#ftPot)" stroke={C.ink} strokeWidth="1.2" />
      <path d={`M708 ${b - 2} h48`} stroke="#fff" strokeWidth="1" opacity="0.08" />
      <ellipse cx="732" cy={b - 22} rx="29" ry="18" fill="url(#ftLeafBig)" stroke={C.ink} strokeWidth="1.2" />
      {[[-16, -4, 9, 6], [-4, -10, 11, 7], [12, -7, 9, 6], [2, 2, 12, 7], [17, 3, 7, 5], [-13, 6, 8, 5]].map(([x, y, rx, ry], i) => (
        <ellipse key={i} cx={732 + x} cy={b - 23 + y} rx={rx} ry={ry} fill="#7ad36f" opacity={0.2 + (i % 3) * 0.1} />
      ))}
    </g>
  )
})

/* ------------------------------------------------------------- materials -- */

function Defs() {
  const v = (id: string, stops: [string, string, number?][]) => (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      {stops.map(([offset, color, o]) => (
        <stop key={offset} offset={offset} stopColor={color} stopOpacity={o ?? 1} />
      ))}
    </linearGradient>
  )
  const glow = (id: string, color: string, o: number) => (
    <radialGradient id={id}>
      <stop offset="0%" stopColor={color} stopOpacity={o} />
      <stop offset="100%" stopColor={color} stopOpacity="0" />
    </radialGradient>
  )
  const tile = (x: number, y: number, fill: string) => (
    <g key={`${x}-${y}`}>
      <rect x={x + 0.6} y={y + 0.6} width="24.8" height="24.8" rx="0.8" fill={fill} />
      <path d={`M${x + 1} ${y + 25} V${y + 1} H${x + 25}`} fill="none" stroke="#fff" strokeOpacity="0.055" strokeWidth="0.8" />
      <path d={`M${x + 25} ${y + 1} V${y + 25} H${x + 1}`} fill="none" stroke="#000" strokeOpacity="0.28" strokeWidth="0.8" />
    </g>
  )
  return (
    <defs>
      <pattern id="ftTile" width="52" height="52" patternUnits="userSpaceOnUse">
        <rect width="52" height="52" fill="#151518" />
        {tile(0, 0, '#232328')}
        {tile(26, 0, '#26262b')}
        {tile(0, 26, '#27272c')}
        {tile(26, 26, '#222227')}
      </pattern>
      <pattern id="ftTileRoom" width="52" height="52" patternUnits="userSpaceOnUse">
        <rect width="52" height="52" fill="#18181c" />
        {tile(0, 0, '#2a2a30')}
        {tile(26, 0, '#2e2e34')}
        {tile(0, 26, '#2f2f35')}
        {tile(26, 26, '#29292f')}
      </pattern>
      {v('ftBandSheen', [['0%', '#000', 0.34], ['45%', '#000', 0], ['100%', '#fff', 0.035]])}
      {v('ftRoomSheen', [['0%', '#000', 0.36], ['22%', '#000', 0], ['60%', '#fff', 0.02], ['100%', '#000', 0.24]])}
      {glow('ftPool', '#fff0da', 0.12)}
      {glow('ftShadow', '#000', 0.62)}
      {v('ftWall', [['0%', '#32323a'], ['100%', '#1c1c21']])}
      {v('ftUnderWall', [['0%', '#000', 0.5], ['100%', '#000', 0]])}
      {v('ftOverCounter', [['0%', '#000', 0], ['100%', '#000', 0.42]])}
      {v('ftCorridor', [['0%', '#232329'], ['50%', '#1c1c21'], ['100%', '#141418']])}
      {v('ftDoorLight', [['0%', '#ffe3bd', 0.2], ['100%', '#ffe3bd', 0]])}
      {v('ftStripDown', [['0%', '#ffe3bd', 0.16], ['100%', '#ffe3bd', 0]])}
      {v('ftCounter', [['0%', '#474750'], ['30%', '#35353d'], ['34%', '#26262c'], ['100%', '#1a1a1e']])}
      <linearGradient id="ftPost">
        <stop offset="0%" stopColor="#2b2b32" />
        <stop offset="50%" stopColor="#1f1f24" />
        <stop offset="100%" stopColor="#17171b" />
      </linearGradient>

      {v('ftBoothBack', [['0%', '#33333b'], ['100%', '#222228']])}
      <linearGradient id="ftPartition">
        <stop offset="0%" stopColor="#66666f" />
        <stop offset="35%" stopColor="#45454e" />
        <stop offset="100%" stopColor="#2c2c33" />
      </linearGradient>
      {v('ftDesk', [['0%', '#5b5b65'], ['100%', '#42424b']])}
      {v('ftDeskFace', [['0%', '#2f2f36'], ['100%', '#1e1e23']])}
      {v('ftAlu', [['0%', '#c9ccd3'], ['55%', '#9a9da6'], ['100%', '#74777f']])}
      {v('ftMetal', [['0%', '#55555f'], ['100%', '#3f3f48']])}
      {v('ftWood', [['0%', '#a3855f'], ['100%', '#7e6446']])}
      {v('ftWoodFace', [['0%', '#64503a'], ['100%', '#473826']])}
      {v('ftLeather', [['0%', '#8a6040'], ['55%', '#6b4a30'], ['100%', '#4a3322']])}
      {v('ftLeatherDeep', [['0%', '#5e4029'], ['100%', '#38261a']])}
      {v('ftGreen', [['0%', '#74c869'], ['55%', '#4ea548'], ['100%', '#2f6b39']])}
      {v('ftGreenDeep', [['0%', '#3f8a40'], ['100%', '#245329']])}
      {v('ftOrange', [['0%', '#ea9a5c'], ['12%', '#d07a42'], ['100%', '#a4562a']])}
      {v('ftGlass', [['0%', '#93a2b0', 0.85], ['100%', '#4a545e', 0.7]])}
      {v('ftPot', [['0%', '#4c4c56'], ['100%', '#2a2a31']])}
      {v('ftScreenOff', [['0%', '#1f242b'], ['100%', '#12151a']])}
      {AGENTS.map((agent) => (
        <g key={agent.station.id}>{glow(`ftGlow-${agent.station.id}`, agent.color, 1)}</g>
      ))}
      {v('ftScreenSpill', [['0%', '#e08a4c', 0.16], ['100%', '#e08a4c', 0]])}
      <radialGradient id="ftLeaf" cx="38%" cy="28%" r="80%">
        <stop offset="0%" stopColor="#5fb457" />
        <stop offset="50%" stopColor="#357a3f" />
        <stop offset="100%" stopColor="#1f4d2a" />
      </radialGradient>
      <radialGradient id="ftLeafBig" cx="36%" cy="24%" r="85%">
        <stop offset="0%" stopColor="#74cc69" />
        <stop offset="50%" stopColor="#469a45" />
        <stop offset="100%" stopColor="#235a2c" />
      </radialGradient>
    </defs>
  )
}

/* ----------------------------------------------------------- building kit -- */

function Room({ x, w, h, pools }: { x: number; w: number; h: number; pools: [number, number][] }) {
  return (
    <g>
      <rect x={x} y="152" width={w} height={h} fill="url(#ftTileRoom)" />
      <rect x={x} y="152" width={w} height={h} fill="url(#ftRoomSheen)" />
      {pools.map(([cx, cy]) => (
        <ellipse key={cx} cx={cx} cy={cy} rx="120" ry="70" fill="url(#ftPool)" />
      ))}
      {h > 230 ? pools.map(([cx, cy]) => (
        <ellipse key={`d${cx}`} cx={cx} cy={cy + h - 150} rx="120" ry="70" fill="url(#ftPool)" />
      )) : null}
      <rect x={x} y="152" width={w} height="16" fill="url(#ftWall)" />
      <rect x={x} y="152" width={w} height="1.2" fill={C.edge} opacity="0.32" />
      <rect x={x} y="166.6" width={w} height="1.2" fill="#ffd9a0" opacity="0.2" />
      <rect x={x} y="168" width={w} height="16" fill="url(#ftUnderWall)" />
    </g>
  )
}

/** An opening in a room's top wall, out to the corridor. */
function Doorway({ x }: { x: number }) {
  return (
    <g>
      {/* the corridor's floor, seen through it, and its light falling in */}
      <rect x={x - 15} y="149" width="30" height="20" fill="#2c2c32" />
      <rect x={x - 15} y="149" width="30" height="3" fill="url(#ftStripDown)" />
      <rect x={x - 15} y="167.4" width="30" height="1.4" fill="#ffd9a0" opacity="0.45" />
      <path d={`M${x - 15} 169 h30 l5 22 h-40 z`} fill="url(#ftDoorLight)" />
      {[x - 18.6, x + 15].map((px) => (
        <g key={px}>
          <rect x={px} y="149.6" width="3.6" height="21" rx="0.9" fill="#4a4a53" stroke={C.ink} strokeWidth="0.8" />
          <rect x={px + 0.8} y="150.4" width="1" height="19" fill="#fff" opacity="0.16" />
        </g>
      ))}
      <rect x={x - 11.5} y="172" width="23" height="8.4" rx="1.4" fill="#3a3237" stroke={C.ink} strokeWidth="0.6" />
      <rect x={x - 9.8} y="173.6" width="19.6" height="5.2" rx="0.8" fill="none" stroke="#8a7052" strokeWidth="0.7" opacity="0.6" />
    </g>
  )
}

/** The passage between the rooms: open to the corridor, and to the right-hand room. */
function Hall({ h }: { h: number }) {
  return (
    <g>
      <rect x="450" y="150" width="37" height={h + 2} fill="url(#ftTileRoom)" />
      <rect x="450" y="150" width="37" height={h + 2} fill="#000" opacity="0.2" />
      <rect x="455" y="149" width="27" height="20" fill="#2c2c32" />
      <rect x="455" y="167.4" width="27" height="1.4" fill="#ffd9a0" opacity="0.45" />
      <rect x="455" y="169" width="27" height="24" fill="url(#ftDoorLight)" />
      <rect x="450" y="151" width="5" height={h + 1} fill="url(#ftPost)" stroke={C.ink} strokeWidth="0.6" />
      <rect x="482" y="151" width="5" height="78" fill="url(#ftPost)" stroke={C.ink} strokeWidth="0.6" />
      <rect x="482" y="266" width="5" height={Math.max(0, h - 114)} fill="url(#ftPost)" stroke={C.ink} strokeWidth="0.6" />
      <rect x="451" y="153" width="0.9" height={h - 4} fill={C.edge} opacity="0.22" />
      <rect x="483" y="153" width="0.9" height="74" fill={C.edge} opacity="0.18" />
      {[226, 264].map((y) => (
        <rect key={y} x="480.6" y={y} width="7.8" height="4" rx="1" fill="url(#ftMetal)" stroke={C.ink} strokeWidth="0.7" />
      ))}
    </g>
  )
}

/** The way across the floor, marked with a row of small floor lights. */
function Walkway({ d }: { d: string }) {
  return (
    <g fill="none" strokeLinejoin="round" strokeLinecap="round">
      <path d={d} stroke="#ffd9a0" strokeWidth="1.3" strokeDasharray="0.1 7" opacity="0.34" />
    </g>
  )
}

function Rug({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <g>
      <rect x={x} y={y + 1.5} width={w} height={h} rx="5" fill="#000" opacity="0.35" />
      <rect x={x} y={y} width={w} height={h} rx="5" fill="#38343a" />
      <rect x={x + 3} y={y + 3} width={w - 6} height={h - 6} rx="3.5" fill="none" stroke="#8a7052" strokeWidth="1" opacity="0.5" />
      <rect x={x + 6.5} y={y + 6.5} width={w - 13} height={h - 13} rx="2.5" fill="#2f2c32" />
      {Array.from({ length: Math.floor((w - 24) / 14) }).map((_, i) => (
        <path key={i} d={`M${x + 14 + i * 14} ${y + 11} v${h - 22}`} stroke="#fff" strokeWidth="0.7" opacity="0.03" />
      ))}
    </g>
  )
}

/** A piece of furniture: a lit top, a darker front, and a shadow under it. */
function Block({
  x, y, w, h, front, top, face, legs = false,
}: {
  x: number
  y: number
  w: number
  h: number
  /** How much of the height is the front face. */
  front: number
  top: string
  face: string
  legs?: boolean
}) {
  return (
    <g>
      <ellipse cx={x + w / 2} cy={y + h} rx={w * 0.6} ry="5" fill="url(#ftShadow)" />
      {legs ? (
        <>
          <rect x={x + 2} y={y + h - 5} width="4" height="7" fill={C.ink} />
          <rect x={x + w - 6} y={y + h - 5} width="4" height="7" fill={C.ink} />
        </>
      ) : null}
      <rect x={x} y={y} width={w} height={h - (legs ? 3 : 0)} rx="2.4" fill={face} stroke={C.ink} strokeWidth="1.2" />
      <rect x={x + 0.6} y={y + 0.6} width={w - 1.2} height={h - front} rx="2" fill={top} />
      <rect x={x + 1.4} y={y + 1} width={w - 2.8} height="0.9" rx="0.45" fill="#fff" opacity="0.24" />
      <rect x={x + 0.6} y={y + h - front} width={w - 1.2} height="1" fill="#000" opacity="0.4" />
    </g>
  )
}

function Sheet({ x, y, w, h, r = 0 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return (
    <g transform={`rotate(${r} ${x + w / 2} ${y + h / 2})`}>
      <rect x={x + 0.6} y={y + 0.9} width={w} height={h} fill="#000" opacity="0.3" />
      <rect x={x} y={y} width={w} height={h} rx="0.5" fill={C.paper} />
      {[0.25, 0.45, 0.65].map((t) => (
        <rect key={t} x={x + w * 0.15} y={y + h * t} width={w * (t === 0.65 ? 0.4 : 0.68)} height="0.9" fill="#5b616b" opacity="0.6" />
      ))}
    </g>
  )
}

/* --------------------------------------------------------- the workstations -- */

/**
 * One of the four booths on the top wall: padded partitions, a lit shelf, a
 * desk with its owner's kit on it, and their chair pulled up to it.
 */
function Booth({ id, x, lit, chairs }: { id: string; x: number; lit: boolean; chairs: boolean }) {
  const tone = toneOf(id)
  return (
    <g className="ws" data-lit={lit}>
      <rect x={x - 50} y="92" width="100" height="8" fill="url(#ftUnderWall)" />

      {/* back wall, in three padded panels */}
      <rect x={x - 50} y="15" width="100" height="79" rx="2.4" fill="#1c1c21" stroke={C.ink} strokeWidth="1.4" />
      <rect x={x - 45} y="17" width="90" height="42" fill="url(#ftBoothBack)" />
      {[-15, 15].map((d) => (
        <g key={d}>
          <rect x={x + d - 0.5} y="19" width="1" height="39" fill="#000" opacity="0.4" />
          <rect x={x + d + 0.5} y="19" width="0.6" height="39" fill="#fff" opacity="0.06" />
        </g>
      ))}

      {/* booth floor, and the light the workstation throws on it */}
      <rect x={x - 45} y="59" width="90" height="35" fill="#1a1a1f" />
      <ellipse cx={x} cy="84" rx="42" ry="14" fill={`url(#ftGlow-${id})`} className="ws__spill" />

      {/* light strip under the top rail */}
      <rect x={x - 43} y="19.6" width="86" height="1.6" rx="0.8" fill={tone} className="ws__led" />
      <rect x={x - 43} y="21" width="86" height="9" fill={tone} className="ws__wash" />

      <Shelf x={x} />

      {/* partitions */}
      {[-50, 45].map((d) => (
        <g key={d}>
          <rect x={x + d} y="15" width="5" height="80" rx="1.4" fill="url(#ftPartition)" stroke={C.ink} strokeWidth="0.8" />
          <rect x={x + d + 0.8} y="16" width="0.9" height="77" fill="#fff" opacity="0.2" />
          <rect x={x + d} y="89" width="5" height="6" rx="1.4" fill="#24242a" />
        </g>
      ))}
      <rect x={x - 50} y="14.6" width="100" height="4" rx="1.6" fill="#62626c" stroke={C.ink} strokeWidth="0.8" />
      <rect x={x - 49} y="15.2" width="98" height="0.9" rx="0.45" fill="#fff" opacity="0.32" />

      <DeskTop x={x} y={58} w={88} />
      <Monitor id={id} tone={tone} x={x} y={30} w={48} h={28.4} />
      <Keyboard x={x} y={65} tone={tone} />
      <Mug x={x - 33} y={61} tone={tone} />
      <Sheet x={x + 27} y={61} w={11} h={7} r={7} />
      <Tower x={x + 30.6} y={72} tone={tone} />
      {chairs ? <ChairAt x={x} y={132} tone={tone} /> : null}
    </g>
  )
}

function Shelf({ x }: { x: number }) {
  const books = ['#7d8896', '#5d6875', '#94a0ad', '#4c5661', '#7d8896']
  return (
    <g>
      {books.map((c, i) => (
        <rect key={i} x={x - 40 + i * 3.6} y={28 + (i % 3)} width="3.1" height={12.4 - (i % 3)} rx="0.5" fill={c} />
      ))}
      <rect x={x - 17} y="31" width="4" height="9.4" rx="0.8" fill="#a9a9b2" opacity="0.8" />
      <rect x={x - 12.4} y="33" width="6" height="7.4" rx="0.8" fill="#7b7b85" opacity="0.8" />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={x + 5 + i * 3.7} y={29.4 + (i % 2)} width="3.2" height={11 - (i % 2)} rx="0.5" fill={['#3f8a46', '#56a553', '#2f6b39'][i]} />
      ))}
      <rect x={x + 22} y="29" width="16" height="11.4" rx="1.2" fill="url(#ftOrange)" />
      <rect x={x + 27} y="33" width="6" height="3" rx="0.6" fill="#ffe3c2" opacity="0.7" />
      <rect x={x - 44} y="40.4" width="88" height="2.4" rx="0.8" fill="#6a6a74" />
      <rect x={x - 44} y="42.8" width="88" height="4" fill="url(#ftUnderWall)" />
    </g>
  )
}

function DeskTop({ x, y, w, wood = false }: { x: number; y: number; w: number; wood?: boolean }) {
  const l = x - w / 2
  return (
    <g>
      <rect x={l + 2} y={y + 22} width={w - 4} height="6" fill="url(#ftUnderWall)" />
      <rect x={l} y={y} width={w} height="23" rx="2.4" fill={wood ? 'url(#ftWoodFace)' : 'url(#ftDeskFace)'} stroke={C.ink} strokeWidth="1.2" />
      <rect x={l + 0.6} y={y + 0.6} width={w - 1.2} height="14" rx="2" fill={wood ? 'url(#ftWood)' : 'url(#ftDesk)'} />
      <rect x={l + 1.6} y={y + 1} width={w - 3.2} height="0.9" rx="0.45" fill="#fff" opacity="0.28" />
      <rect x={l + 0.6} y={y + 14} width={w - 1.2} height="1.2" fill="#000" opacity="0.38" />
      {/* a pair of drawers either side of the knee space */}
      {[l + 5, l + w - 21].map((dx) => (
        <g key={dx}>
          <rect x={dx} y={y + 16.4} width="16" height="5" rx="0.8" fill="#fff" opacity="0.05" />
          <rect x={dx + 5} y={y + 18.4} width="6" height="1.1" rx="0.55" fill={C.edge} opacity="0.65" />
        </g>
      ))}
    </g>
  )
}

function ChairAt({ x, y, tone, green }: { x: number; y: number; tone: string; green?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <EmptyChair tone={tone} green={green} />
    </g>
  )
}

function Mug({ x, y, tone }: { x: number; y: number; tone: string }) {
  return (
    <g>
      <rect x={x} y={y} width="5" height="6" rx="1" fill={tone} opacity="0.8" />
      <ellipse cx={x + 2.5} cy={y + 0.6} rx="2.5" ry="1" fill="#2a1a10" />
      <path d={`M${x + 5} ${y + 1.6} q2.4 1.2 0 3`} fill="none" stroke={tone} strokeWidth="0.9" opacity="0.8" />
    </g>
  )
}

/** Zeno's desk: two screens, a low back panel, a plant either side. */
function ComputerDesk({ lit, chairs }: { lit: boolean; chairs: boolean }) {
  const tone = toneOf('computer')
  return (
    <g className="ws" data-lit={lit}>
      <rect x="446" y="24" width="72" height="50" rx="2.4" fill="url(#ftBoothBack)" stroke={C.ink} strokeWidth="1.4" />
      <rect x="446" y="23.6" width="72" height="3.6" rx="1.6" fill="#62626c" stroke={C.ink} strokeWidth="0.8" />
      <rect x="450" y="29" width="64" height="1.6" rx="0.8" fill={tone} className="ws__led" />
      <rect x="450" y="30.4" width="64" height="9" fill={tone} className="ws__wash" />
      <rect x="481.5" y="32" width="1" height="38" fill="#000" opacity="0.4" />
      <ellipse cx="482" cy="104" rx="40" ry="13" fill="url(#ftGlow-computer)" className="ws__spill" />
      <DeskTop x={482} y={72} w={76} />
      <Monitor id="computer" tone={tone} x={464.4} y={47} w={34.4} h={21} />
      <Monitor id="computer" art="terminal" tone={tone} x={499.6} y={47} w={34.4} h={21} />
      <Keyboard x={482} y={79} tone={tone} />
      <Tower x={499.5} y={87} tone={tone} />
      <Mug x={450} y={75} tone={tone} />
      <Plant x={444} y={106} s={0.95} />
      <Plant x={525} y={106} s={0.95} />
      {chairs ? <ChairAt x={482} y={136} tone={tone} /> : null}
    </g>
  )
}

/** Aria's corner desk: the speaker tower, a mixer, and a mic on its arm. */
function VoiceDesk({ lit, chairs }: { lit: boolean; chairs: boolean }) {
  const tone = toneOf('voice')
  return (
    <g className="ws" data-lit={lit}>
      <rect x="546" y="46" width="26" height="52" rx="3" fill="url(#ftPot)" stroke={C.ink} strokeWidth="1.4" />
      <rect x="547.4" y="47" width="23.2" height="1" rx="0.5" fill="#fff" opacity="0.25" />
      {[[58, 5.4], [73, 7.6]].map(([cy, r]) => (
        <g key={cy}>
          <circle cx="559" cy={cy} r={r + 1.4} fill="#17171b" />
          <circle cx="559" cy={cy} r={r} fill="#2e2e35" />
          <circle cx="559" cy={cy} r={r * 0.42} fill={tone} className="ws__led" />
        </g>
      ))}
      <ellipse cx="592" cy="110" rx="44" ry="13" fill="url(#ftGlow-voice)" className="ws__spill" />
      <g transform="translate(0 -4)">
        <DeskTop x={592} y={82} w={88} wood />
        <Monitor id="voice" tone={tone} x={592} y={54} w={40} h={24} />
        {/* mixer */}
        <rect x="553" y="85" width="19" height="9" rx="1.4" fill="#1d1d22" stroke={C.ink} strokeWidth="0.8" />
        {[556, 560, 564, 568].map((kx, i) => (
          <g key={kx}>
            <rect x={kx} y="86.6" width="0.9" height="5.8" fill="#6a6a73" />
            <rect x={kx - 0.8} y={87.4 + (i * 1.7) % 4} width="2.5" height="1.6" rx="0.5" fill={i % 2 ? tone : C.edge} />
          </g>
        ))}
        <Keyboard x={592} y={87.4} tone={tone} />
        {/* microphone */}
        <path d="M631 90 L627 74 L616 69" fill="none" stroke="#85858e" strokeWidth="1.5" strokeLinecap="round" />
        <ellipse cx="631" cy="90.6" rx="4" ry="1.6" fill="#2b2b31" />
        <rect x="610.6" y="65.4" width="7.4" height="5" rx="2.5" fill="#c7c7cf" stroke={C.ink} strokeWidth="0.7" transform="rotate(20 614 68)" />
      </g>
      {chairs ? <ChairAt x={592} y={138} tone={tone} /> : null}
    </g>
  )
}

/** Kai's desk, backed onto the server wall it looks things up in. */
function ResearchDesk({ lit, chairs }: { lit: boolean; chairs: boolean }) {
  const tone = toneOf('research')
  return (
    <g className="ws" data-lit={lit}>
      <ellipse cx="586" cy="228" rx="40" ry="12" fill="url(#ftGlow-research)" className="ws__spill" />
      <DeskTop x={586} y={187} w={60} />
      <Monitor id="research" tone={tone} x={586} y={160.6} w={38} h={22.8} />
      <Keyboard x={586} y={193} tone={tone} />
      <Mug x={560} y={190} tone={tone} />
      <rect x="606" y="187.6" width="8" height="2.4" rx="0.6" fill="#b388ff" opacity="0.7" />
      <rect x="605.4" y="190" width="9" height="2.4" rx="0.6" fill="#facc15" opacity="0.7" />
      {chairs ? <ChairAt x={586} y={246} tone={tone} green /> : null}
    </g>
  )
}

function ServerWall({ lit }: { lit: boolean }) {
  return (
    <g className="ws" data-lit={lit}>
      <ellipse cx="548" cy="209" rx="62" ry="6" fill="url(#ftShadow)" />
      <rect x="492" y="164" width="113" height="44" rx="2.4" fill="#1d1d22" stroke={C.ink} strokeWidth="1.4" />
      <rect x="492.8" y="164.8" width="111.4" height="1.2" rx="0.6" fill="#fff" opacity="0.2" />
      {[497, 524, 551, 578].map((x, r) => (
        <g key={x}>
          <rect x={x} y="168" width="24" height="36" rx="1.6" fill="#0f0f12" />
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <rect x={x + 1.6} y={169.8 + i * 6.7} width="20.8" height="5.2" rx="0.8" fill="url(#ftDeskFace)" />
              <rect x={x + 3} y={171.6 + i * 6.7} width="9" height="1.2" rx="0.6" fill="#000" opacity="0.6" />
              <circle cx={x + 17} cy={172.3 + i * 6.7} r="0.9" fill={(i + r) % 4 === 0 ? '#ffa04d' : '#4ade80'}
                      opacity={(i * 3 + r) % 5 ? 0.85 : 0.3} />
              <circle cx={x + 20} cy={172.3 + i * 6.7} r="0.9" fill="#facc15" className="ws__led" />
            </g>
          ))}
        </g>
      ))}
    </g>
  )
}

/* --------------------------------------------------------------- furniture -- */

function WaitingCorner() {
  return (
    <g>
      <rect x="674" y="15" width="110" height="31" rx="2.4" fill="url(#ftBoothBack)" stroke={C.ink} strokeWidth="1.2" />
      <rect x="675" y="15.6" width="108" height="1" fill="#fff" opacity="0.2" />
      <Picture x={687} y={19} w={28} h={22} art="hills" />
      <Picture x={719} y={19} w={28} h={22} art="planet" />
      <Picture x={751} y={19} w={28} h={22} art="lines" />
      <rect x="678" y="92" width="110" height="38" rx="4" fill="#38343a" />
      <rect x="681" y="95" width="104" height="32" rx="3" fill="none" stroke="#8a7052" strokeWidth="0.9" opacity="0.45" />
      {[688, 724, 760].map((x) => (
        <WoodChair key={x} x={x} y={84} />
      ))}
      <Block x={698} y={115} w={68} h={14} front={5} top="url(#ftWood)" face="url(#ftWoodFace)" legs />
      <Sheet x={712} y={116} w={11} h={6.4} r={-5} />
      <rect x="738" y="116.4" width="12" height="6" rx="0.8" fill={C.red} />
    </g>
  )
}

function Picture({ x, y, w, h, art }: { x: number; y: number; w: number; h: number; art: 'hills' | 'planet' | 'lines' }) {
  const ix = x + 2.6
  const iy = y + 2.6
  const iw = w - 5.2
  const ih = h - 5.2
  return (
    <g>
      <rect x={x + 0.8} y={y + 1.6} width={w} height={h} rx="1.4" fill="#000" opacity="0.4" />
      <rect x={x} y={y} width={w} height={h} rx="1.4" fill="url(#ftWood)" stroke={C.ink} strokeWidth="0.9" />
      <rect x={ix} y={iy} width={iw} height={ih} fill="#1b1d24" />
      {art === 'hills' ? (
        <>
          <circle cx={ix + iw * 0.72} cy={iy + ih * 0.34} r="2.6" fill="#ffb347" />
          <path d={`M${ix} ${iy + ih} v-${ih * 0.35} l${iw * 0.3} -${ih * 0.3} l${iw * 0.26} ${ih * 0.26} l${iw * 0.2} -${ih * 0.18} l${iw * 0.24} ${ih * 0.3} v${ih * 0.27} z`} fill="#6b5740" />
        </>
      ) : art === 'planet' ? (
        <>
          <circle cx={ix + iw / 2} cy={iy + ih / 2} r={ih * 0.27} fill="#c9d4e2" />
          <ellipse cx={ix + iw / 2} cy={iy + ih / 2} rx={iw * 0.38} ry={ih * 0.13} fill="none" stroke="#ffb347" strokeWidth="1.2" transform={`rotate(-16 ${ix + iw / 2} ${iy + ih / 2})`} />
        </>
      ) : (
        [0, 1, 2, 3].map((i) => (
          <rect key={i} x={ix + 2 + i * (iw / 4.6)} y={iy + 2 + ((i * 5) % 4)} width="2.8" height={ih - 5 - ((i * 3) % 5)} rx="0.6"
                fill={['#e08a4c', '#4ea548', '#b388ff', '#facc15'][i]} opacity="0.75" />
        ))
      )}
      <path d={`M${ix} ${iy} h${iw * 0.4} l-${ih * 0.6} ${ih} h-${Math.max(0, iw * 0.4 - ih * 0.6)} z`} fill="#fff" opacity="0.07" />
    </g>
  )
}

function WoodChair({ x, y, big = false }: { x: number; y: number; big?: boolean }) {
  const s = big ? 1.3 : 1
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} strokeWidth={1.1 / s}>
      <ellipse cx="11" cy="31" rx="15" ry="4" fill="url(#ftShadow)" stroke="none" />
      <rect x="1.4" y="23" width="3" height="8" fill="#3d3022" />
      <rect x="17.6" y="23" width="3" height="8" fill="#3d3022" />
      <rect x="0.6" y="0" width="20.8" height="16" rx="3" fill="url(#ftWood)" />
      {[5, 9.4, 13.8].map((sx) => (
        <rect key={sx} x={sx} y="3" width="2.4" height="11" rx="1" fill="#4b3b29" stroke="none" />
      ))}
      <rect x="0" y="14" width="22" height="10" rx="2.6" fill="url(#ftWoodFace)" />
      <rect x="1.2" y="13.4" width="19.6" height="6.6" rx="2.6" fill="url(#ftLeather)" stroke="none" />
      <rect x="4" y="14.4" width="14" height="1.1" rx="0.55" fill="#fff" opacity="0.22" stroke="none" />
    </g>
  )
}

function Vending({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const ih = h - 20
  const rows = Math.max(2, Math.floor(ih / 9))
  const goods = ['#facc15', '#4ade80', '#e8e8ee', '#ff8a5c', '#7dd3fc', '#b388ff']
  return (
    <g>
      <ellipse cx={x + w / 2} cy={y + h} rx={w * 0.62} ry="5" fill="url(#ftShadow)" />
      <rect x={x} y={y} width={w} height={h} rx="3.4" fill="url(#ftOrange)" stroke={C.ink} strokeWidth="1.4" />
      <rect x={x + 2} y={y + 1.2} width={w - 4} height="1.2" rx="0.6" fill="#fff" opacity="0.4" />
      <rect x={x + 4} y={y + 5} width={w - 14} height={ih + 2} rx="1.8" fill="#15161b" stroke={C.ink} strokeWidth="0.8" />
      {Array.from({ length: rows }).map((_, r) => (
        <g key={r}>
          {Array.from({ length: Math.floor((w - 18) / 5) }).map((__, c) => (
            <rect key={c} x={x + 6.2 + c * 5} y={y + 7.6 + r * 9} width="3.4" height="5" rx="0.9" fill={goods[(r * 2 + c) % goods.length]} opacity="0.82" />
          ))}
          <rect x={x + 5} y={y + 13 + r * 9} width={w - 16} height="0.9" fill="#8a8a94" opacity="0.7" />
        </g>
      ))}
      <path d={`M${x + 5} ${y + 6} h9 l-7 ${ih} h-2 z`} fill="#fff" opacity="0.13" />
      <rect x={x + w - 8} y={y + 7} width="5" height="6" rx="0.8" fill="#15161b" />
      <rect x={x + w - 7.2} y={y + 8} width="3.4" height="1.6" fill="#4ade80" />
      <rect x={x + w - 6.8} y={y + 16} width="2.6" height="5" rx="0.6" fill="#7a3c1b" />
      <rect x={x + 8} y={y + h - 9.4} width={w - 22} height="5.4" rx="1.4" fill="#15161b" />
      <rect x={x + 8} y={y + h - 9.4} width={w - 22} height="1.2" rx="0.6" fill="#fff" opacity="0.12" />
    </g>
  )
}

function Sofa({ x, y }: { x: number; y: number }) {
  return (
    <g strokeWidth="1.3">
      <ellipse cx={x + 31} cy={y + 41} rx="38" ry="5.4" fill="url(#ftShadow)" stroke="none" />
      <rect x={x} y={y} width="62" height="22" rx="6" fill="url(#ftLeatherDeep)" />
      <rect x={x + 6} y={y + 2.4} width="24" height="17" rx="4" fill="url(#ftLeather)" />
      <rect x={x + 32} y={y + 2.4} width="24" height="17" rx="4" fill="url(#ftLeather)" />
      <path d={`M${x + 10} ${y + 5.4} h16 M${x + 36} ${y + 5.4} h16`} stroke="#fff" strokeWidth="1.3" opacity="0.2" strokeLinecap="round" />
      <rect x={x + 4} y={y + 27} width="54" height="12" rx="3" fill="url(#ftLeatherDeep)" />
      <rect x={x + 6} y={y + 18} width="24.6" height="12" rx="3.4" fill="url(#ftLeather)" />
      <rect x={x + 31.4} y={y + 18} width="24.6" height="12" rx="3.4" fill="url(#ftLeather)" />
      <path d={`M${x + 10} ${y + 20.4} h16 M${x + 36} ${y + 20.4} h16`} stroke="#fff" strokeWidth="1.2" opacity="0.18" strokeLinecap="round" />
      <rect x={x - 2} y={y + 9} width="9" height="30" rx="4" fill="url(#ftLeather)" />
      <rect x={x + 55} y={y + 9} width="9" height="30" rx="4" fill="url(#ftLeather)" />
      <rect x={x + 41} y={y + 7} width="12" height="11" rx="3" fill="#c8703a" transform={`rotate(12 ${x + 47} ${y + 12})`} />
    </g>
  )
}

function Armchair({ x, y }: { x: number; y: number }) {
  return (
    <g strokeWidth="1.3">
      <ellipse cx={x + 19} cy={y + 32} rx="23" ry="4.6" fill="url(#ftShadow)" stroke="none" />
      <rect x={x + 3} y={y} width="32" height="22" rx="8" fill="url(#ftLeatherDeep)" />
      <rect x={x + 7} y={y + 2.4} width="24" height="17" rx="5.4" fill="url(#ftLeather)" />
      <rect x={x + 5} y={y + 17} width="28" height="13" rx="4" fill="url(#ftLeather)" />
      <rect x={x} y={y + 9} width="8" height="21" rx="3.8" fill="url(#ftLeather)" />
      <rect x={x + 30} y={y + 9} width="8" height="21" rx="3.8" fill="url(#ftLeather)" />
      <path d={`M${x + 12} ${y + 5} h14 M${x + 11} ${y + 19.6} h16`} stroke="#fff" strokeWidth="1.2" opacity="0.2" strokeLinecap="round" />
    </g>
  )
}

/** The small cabinet beside the armchair, with a lamp on it. */
function Pedestal({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <Block x={x} y={y} w={32} h={40} front={28} top="url(#ftMetal)" face="url(#ftDeskFace)" />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x={x + 3} y={y + 14 + i * 8.4} width="26" height="7" rx="1" fill="#fff" opacity="0.05" />
          <rect x={x + 12} y={y + 17 + i * 8.4} width="8" height="1.3" rx="0.65" fill={C.edge} opacity="0.6" />
        </g>
      ))}
      <ellipse cx={x + 23} cy={y + 2} rx="19" ry="12" fill="url(#ftPool)" />
      <rect x={x + 22} y={y - 4} width="1.8" height="10" fill="#85858e" />
      <path d={`M${x + 17} ${y - 3} l3 -7 h6 l3 7 z`} fill="#ffd9a0" stroke={C.ink} strokeWidth="0.8" />
    </g>
  )
}

function WaterCooler({ x, y }: { x: number; y: number }) {
  return (
    <g strokeWidth="1.2">
      <ellipse cx={x + 13} cy={y + 37} rx="17" ry="4" fill="url(#ftShadow)" stroke="none" />
      <rect x={x + 1} y={y + 11} width="24" height="26" rx="3" fill="#d2d2d9" />
      <rect x={x + 1.6} y={y + 26} width="22.8" height="10.4" rx="2.4" fill="#8f8f99" stroke="none" />
      <rect x={x + 6} y={y + 15} width="14" height="9" rx="1.2" fill="#23262c" stroke="none" />
      <rect x={x + 8} y={y + 16} width="2.6" height="3.4" rx="0.8" fill="#7dd3fc" stroke="none" />
      <rect x={x + 15.4} y={y + 16} width="2.6" height="3.4" rx="0.8" fill="#ff7a6b" stroke="none" />
      <path d={`M${x + 4} ${y + 9} v-9 q0 -5 5 -5 h8 q5 0 5 5 v9 q0 3 -3 3 h-12 q-3 0 -3 -3 z`} fill="#9fd0ea" fillOpacity="0.72" />
      <path d={`M${x + 4.6} ${y + 1} h16.8 v8 q0 2.4 -2.4 2.4 h-12 q-2.4 0 -2.4 -2.4 z`} fill="#4f9cc4" opacity="0.6" stroke="none" />
      <rect x={x + 6.4} y={y - 2} width="2" height="10" rx="1" fill="#fff" opacity="0.5" stroke="none" />
    </g>
  )
}

function Copier({ x, y }: { x: number; y: number }) {
  return (
    <g strokeWidth="1.3">
      <ellipse cx={x + 25} cy={y + 55} rx="31" ry="5" fill="url(#ftShadow)" stroke="none" />
      <rect x={x} y={y} width="50" height="55" rx="3" fill="url(#ftPot)" />
      <rect x={x + 1.4} y={y + 0.8} width="47" height="1.2" rx="0.6" fill="#fff" opacity="0.3" stroke="none" />
      <rect x={x + 4} y={y + 4} width="42" height="20" rx="1.8" fill="#121317" />
      <rect x={x + 6} y={y + 6} width="26" height="16" rx="1" fill="url(#ftGlass)" stroke="none" />
      <path d={`M${x + 7} ${y + 7} h9 l-6 14 h-3 z`} fill="#fff" opacity="0.18" stroke="none" />
      <rect x={x + 34.6} y={y + 7} width="9" height="5" rx="0.8" fill="#7dd3fc" opacity="0.65" stroke="none" />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={x + 36 + i * 3.2} cy={y + 17} r="1.1" fill={i ? C.edge : '#4ade80'} stroke="none" />
      ))}
      <rect x={x + 4} y={y + 28} width="42" height="9" rx="1.4" fill="#15161a" />
      <rect x={x + 8} y={y + 30} width="34" height="9" rx="0.6" fill={C.paper} stroke="none" />
      <rect x={x + 11} y={y + 32.6} width="20" height="1" fill="#5b616b" opacity="0.6" stroke="none" />
      <rect x={x + 11} y={y + 35} width="26" height="1" fill="#5b616b" opacity="0.6" stroke="none" />
      <rect x={x + 5} y={y + 43} width="40" height="8" rx="1" fill="#fff" fillOpacity="0.06" stroke="none" />
      <rect x={x + 19} y={y + 46} width="12" height="1.6" rx="0.8" fill={C.edge} opacity="0.7" stroke="none" />
    </g>
  )
}

function DisplayCounter({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <Block x={x} y={y} w={66} h={32} front={12} top="#2a2a30" face="url(#ftDeskFace)" />
      <rect x={x + 3.4} y={y + 3} width="59" height="14.6" rx="1.4" fill="#0f1013" />
      {['#c8703a', '#9a9aa3', '#4ea548', '#b388ff', '#facc15'].map((c, i) => (
        <g key={c}>
          <rect x={x + 8 + i * 11} y={y + 8} width="7" height="7" rx="1.4" fill={c} opacity="0.75" />
          <rect x={x + 8 + i * 11} y={y + 8} width="7" height="1.6" rx="0.8" fill="#fff" opacity="0.3" />
        </g>
      ))}
      <rect x={x + 3.4} y={y + 3} width="59" height="14.6" rx="1.4" fill="url(#ftGlass)" opacity="0.28" />
      <path d={`M${x + 6} ${y + 4} h14 l-8 13 h-6 z`} fill="#fff" opacity="0.1" />
      <rect x={x + 6} y={y + 24} width="24" height="1.4" rx="0.7" fill={C.edge} opacity="0.4" />
      <rect x={x + 36} y={y + 24} width="24" height="1.4" rx="0.7" fill={C.edge} opacity="0.4" />
    </g>
  )
}

/** The red drawer rack. */
function ToolRack({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <ellipse cx={x + 23} cy={y + 61} rx="28" ry="5" fill="url(#ftShadow)" />
      <rect x={x} y={y} width="46" height="60" rx="3" fill="#232328" stroke={C.ink} strokeWidth="1.4" />
      <rect x={x + 1.4} y={y + 0.8} width="43" height="1.2" rx="0.6" fill="#fff" opacity="0.25" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <rect x={x + 4} y={y + 5 + i * 10.6} width="38" height="9" rx="1.6" fill="#a8393f" />
          <rect x={x + 4} y={y + 5 + i * 10.6} width="38" height="1.4" rx="0.7" fill="#fff" opacity="0.22" />
          <rect x={x + 4} y={y + 11.6 + i * 10.6} width="38" height="2.4" rx="1.2" fill="#000" opacity="0.24" />
          <rect x={x + 15} y={y + 8.4 + i * 10.6} width="16" height="2" rx="1" fill="#e4c3c5" opacity="0.8" />
        </g>
      ))}
    </g>
  )
}

function ScannerBed({ x, y }: { x: number; y: number }) {
  return (
    <g strokeWidth="1.3">
      <ellipse cx={x + 34} cy={y + 78} rx="40" ry="6" fill="url(#ftShadow)" stroke="none" />
      <rect x={x} y={y} width="68" height="78" rx="6" fill="url(#ftPot)" />
      <rect x={x + 2} y={y + 1} width="64" height="1.2" rx="0.6" fill="#fff" opacity="0.28" stroke="none" />
      <rect x={x + 5} y={y + 6} width="58" height="34" rx="4" fill="#101216" />
      <rect x={x + 7} y={y + 8} width="54" height="30" rx="3" fill="url(#ftGlass)" opacity="0.8" stroke="none" />
      <path d={`M${x + 9} ${y + 10} h18 l-14 26 h-4 z`} fill="#fff" opacity="0.14" stroke="none" />
      <rect x={x + 9} y={y + 24} width="50" height="1.4" rx="0.7" fill="#cdeaff" opacity="0.6" stroke="none" />
      <rect x={x + 5} y={y + 44} width="58" height="29" rx="4" fill="url(#ftLeatherDeep)" />
      <rect x={x + 7} y={y + 45.4} width="54" height="22" rx="3.4" fill="url(#ftLeather)" stroke="none" />
      <path d={`M${x + 25} ${y + 46} v21 M${x + 43} ${y + 46} v21`} stroke="#000" strokeWidth="0.9" opacity="0.24" />
      <path d={`M${x + 11} ${y + 48} h46`} stroke="#fff" strokeWidth="1.2" opacity="0.18" strokeLinecap="round" />
    </g>
  )
}

function Plant({ x, y, s = 1, pot = true }: { x: number; y: number; s?: number; pot?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} strokeWidth={1.2 / s}>
      {pot ? (
        <>
          <ellipse cy="11" rx="13" ry="3.4" fill="url(#ftShadow)" stroke="none" />
          <path d="M-8 0 h16 l-1.6 10 q-6.4 2 -12.8 0 z" fill="url(#ftPot)" />
          <rect x="-8.8" y="-1.4" width="17.6" height="3.4" rx="1.4" fill="#5d5d68" />
        </>
      ) : null}
      <ellipse cy="-9" rx="12.4" ry="10.4" fill="url(#ftLeaf)" />
      <ellipse cx="-7" cy="-4.4" rx="7" ry="5.8" fill="url(#ftLeaf)" />
      <ellipse cx="7" cy="-4.4" rx="7" ry="5.8" fill="url(#ftLeaf)" />
      <g stroke="none">
        <path d="M0 -3 q-1 -8 -6 -12 M0 -3 q1 -9 6 -12 M0 -3 v-14" fill="none" stroke="#1c4526" strokeWidth="0.9" opacity="0.7" />
        <ellipse cx="-5" cy="-13.4" rx="4.6" ry="2.8" fill="#86d97b" opacity="0.5" transform="rotate(-28 -5 -13.4)" />
        <ellipse cx="4.6" cy="-14" rx="4" ry="2.4" fill="#86d97b" opacity="0.36" transform="rotate(28 4.6 -14)" />
        <ellipse cx="-8" cy="-6" rx="3.4" ry="2" fill="#86d97b" opacity="0.3" transform="rotate(-18 -8 -6)" />
      </g>
    </g>
  )
}

function Bush({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} strokeWidth="1.1">
      <ellipse cy="6.6" rx="16" ry="3.4" fill="url(#ftShadow)" stroke="none" />
      <ellipse cx="-6.4" cy="1" rx="8" ry="6" fill="url(#ftLeaf)" />
      <ellipse cx="6.4" cy="1" rx="8" ry="6" fill="url(#ftLeaf)" />
      <ellipse cy="-1.6" rx="9" ry="7.4" fill="url(#ftLeaf)" />
      <g stroke="none" fill="#86d97b">
        <ellipse cx="-3" cy="-5" rx="3.6" ry="1.8" opacity="0.42" />
        <ellipse cx="7" cy="-1.4" rx="2.8" ry="1.4" opacity="0.28" />
        <ellipse cx="-9" cy="-0.6" rx="2.6" ry="1.3" opacity="0.28" />
      </g>
    </g>
  )
}
