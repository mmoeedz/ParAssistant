import type { ReactNode } from 'react'

/**
 * What an agent works with: the computers on the desks and the chair in front
 * of them. Kept apart from the floor because the chair is not furniture once
 * somebody is in it: it turns to the desk with them (see Seated in TownStage).
 *
 * Gradients (ft…) are defined once, in TownFloor.
 */

const INK = '#0e0e11'
const FONT_BLUE = '#8ab4f8'

/* --------------------------------------------------------------- computers -- */

/**
 * A slim widescreen monitor on an aluminium stand. `x` is its centre, `y` its
 * top edge. What it shows is the program that desk's job is done in.
 */
export function Monitor({ id, tone, x, y, w, h, art = id }: {
  id: string; tone: string; x: number; y: number; w: number; h: number; art?: string
}) {
  const l = x - w / 2
  const [sw, sh] = [w - 1.8, h - 3]
  return (
    <g>
      {/* stand: a neck, a flat foot, and its shadow on the desk */}
      <ellipse cx={x} cy={y + h + 5.6} rx={w * 0.27} ry="1.7" fill="#000" opacity="0.4" />
      <path d={`M${x - 2.6} ${y + h - 2} h5.2 l0.7 6.6 h-6.6 z`} fill="url(#ftAlu)" />
      <rect x={x - w * 0.2} y={y + h + 3.7} width={w * 0.4} height="2" rx="1" fill="url(#ftAlu)" stroke={INK} strokeWidth="0.4" />
      {/* light thrown on the wall behind and the desk below */}
      <ellipse cx={x} cy={y + h / 2 + 2} rx={w * 0.86} ry={h * 0.98} fill={`url(#ftGlow-${id})`} className="ws__halo" />

      {/* case, thin bezel, chin */}
      <rect x={l} y={y} width={w} height={h} rx="1.5" fill="#0b0b0e" stroke="#8d8d97" strokeWidth="0.55" />
      <rect x={l + 0.4} y={y + h - 2.1} width={w - 0.8} height="1.8" rx="0.8" fill="#26262c" />
      <rect x={x - 1.6} y={y + h - 1.5} width="3.2" height="0.55" rx="0.27" fill="#9a9aa3" opacity="0.7" />
      <circle cx={l + w - 2.4} cy={y + h - 1.2} r="0.45" fill={tone} className="ws__led" />

      <rect x={l + 0.9} y={y + 0.9} width={sw} height={sh} rx="0.5" fill="url(#ftScreenOff)" />
      <svg x={l + 0.9} y={y + 0.9} width={sw} height={sh} viewBox="0 0 64 36" preserveAspectRatio="none" className="ws__screen" stroke="none">
        <ScreenArt art={art} tone={tone} />
      </svg>
      {/* glass: one soft diagonal reflection */}
      <path d={`M${l + 0.9} ${y + 0.9} h${sw * 0.46} l-${sh * 0.72} ${sh} h-${Math.max(0, sw * 0.46 - sh * 0.72)} z`} fill="#fff" opacity="0.055" />
    </g>
  )
}

/** Drawn on a 64 x 36 desktop. */
function ScreenArt({ art, tone }: { art: string; tone: string }): ReactNode {
  const bar = (x: number, y: number, w: number, fill: string, h = 1.2, o = 1) => (
    <rect key={`${x}/${y}`} x={x} y={y} width={w} height={h} rx={Math.min(0.6, h / 2)} fill={fill} opacity={o} />
  )
  const windowButtons = (y: number, fill = '#5f6368') => (
    <g stroke={fill} strokeWidth="0.45" fill="none">
      <path d={`M54 ${y} h1.6`} />
      <rect x="57.2" y={y - 0.8} width="1.6" height="1.6" />
      <path d={`M60.4 ${y - 0.8} l1.6 1.6 m0 -1.6 l-1.6 1.6`} />
    </g>
  )

  if (art === 'browser') {
    return (
      <>
        <rect width="64" height="36" fill="#fff" />
        {/* tabs and address bar */}
        <rect width="64" height="4.4" fill="#cfd4dc" />
        <path d="M2 4.4 V2.2 q0 -1 1 -1 h15 q1 0 1 1 V4.4 z" fill="#fff" />
        <circle cx="4.6" cy="2.9" r="0.8" fill={tone} />
        {bar(6.4, 2.4, 9, '#3c4043', 1)}
        {bar(22, 2.4, 9, '#5f6368', 1, 0.6)}
        {bar(35, 2.4, 8, '#5f6368', 1, 0.6)}
        {windowButtons(2.4)}
        <rect y="4.4" width="64" height="4.4" fill="#fff" />
        <path d="M4 5.8 l-1.1 0.9 l1.1 0.9 M6.8 5.8 l1.1 0.9 l-1.1 0.9" fill="none" stroke="#5f6368" strokeWidth="0.5" />
        <rect x="11" y="5.2" width="44" height="2.9" rx="1.45" fill="#eceff3" />
        <rect x="12.6" y="6" width="1.2" height="1.2" rx="0.3" fill="#5f6368" />
        {bar(15, 6.1, 19, '#3c4043', 1)}
        <circle cx="60" cy="6.6" r="1.2" fill="#8ab4f8" />
        <rect y="8.8" width="64" height="0.4" fill="#dadce0" />
        {/* three offers side by side, the page moving under the header */}
        <svg y="9.2" width="64" height="26.8" viewBox="0 0 64 26.8">
          <g className="ws__scroll">
            {bar(4, 2, 24, '#202124', 1.8)}
            {bar(4, 5, 40, '#9aa0a6', 1)}
            {[0, 1].map((row) => [4, 23.4, 42.8].map((x, i) => (
              <g key={`${row}${x}`} transform={`translate(${x} ${8 + row * 21})`}>
                <rect width="17.2" height="19" rx="1.2" fill="#fff" stroke="#dadce0" strokeWidth="0.5" />
                <rect x="1.2" y="1.2" width="14.8" height="8.6" rx="0.6" fill={['#c8dcf4', '#f5dcc4', '#d5e8cf'][(i + row) % 3]} />
                <rect x="5" y="3" width="7.2" height="5" rx="0.8" fill={['#4a72a8', '#b9713a', '#4d8a4a'][(i + row) % 3]} />
                {bar(1.6, 11.4, 11, '#3c4043', 1)}
                {bar(1.6, 14.2, 7, i === 1 ? '#188038' : '#202124', 1.8)}
                <rect x="11" y="13.8" width="4.8" height="2.6" rx="1.3" fill="#1a73e8" />
              </g>
            )))}
          </g>
        </svg>
      </>
    )
  }

  if (art === 'files') {
    const folder = (x: number, y: number, on: boolean) => (
      <g key={`${x}${y}`} transform={`translate(${x} ${y})`}>
        {on ? <rect x="-1.4" y="-1.2" width="11.6" height="11.6" rx="0.8" fill="#cce4f7" /> : null}
        <path d="M0 1 q0 -0.8 0.8 -0.8 h2.6 l1 1.2 h3.6 q0.8 0 0.8 0.8 v4.6 h-8.8 z" fill="#e0a325" />
        <rect y="2.2" width="8.8" height="5" rx="0.6" fill="#ffd45e" />
        <rect y="2.2" width="8.8" height="0.6" rx="0.3" fill="#ffe9a8" />
        {bar(1, 8.4, 6.8, '#4a4a4a', 0.9)}
      </g>
    )
    return (
      <>
        <rect width="64" height="36" fill="#fff" />
        <rect width="64" height="4" fill="#e9edf3" />
        <path d="M2 1.4 h1.4 l0.5 0.6 h1.7 v1.4 h-3.6 z" fill="#ffc83d" />
        {bar(7, 1.7, 10, '#3b3b3b', 1)}
        {windowButtons(2.1)}
        <rect y="4" width="64" height="4" fill="#f8f9fb" />
        <path d="M3.6 5.2 l-0.9 0.8 l0.9 0.8 M6 5.2 l0.9 0.8 l-0.9 0.8" fill="none" stroke="#555" strokeWidth="0.5" />
        <rect x="10" y="4.8" width="35" height="2.5" rx="0.6" fill="#fff" stroke="#d5d9e0" strokeWidth="0.35" />
        {bar(12, 5.6, 8, '#444', 0.9)}
        {bar(21.6, 5.6, 9, '#444', 0.9)}
        <rect x="47" y="4.8" width="15" height="2.5" rx="0.6" fill="#fff" stroke="#d5d9e0" strokeWidth="0.35" />
        {/* side list */}
        <rect y="8" width="14" height="28" fill="#f3f5f8" />
        {[10, 13.4, 16.8, 20.2, 23.6, 27].map((y, i) => (
          <g key={y}>
            {i === 1 ? <rect x="0.8" y={y - 1} width="12.4" height="3" rx="0.6" fill="#dbe7f5" /> : null}
            <rect x="2" y={y - 0.3} width="1.6" height="1.6" rx="0.4" fill={['#0a84d6', '#3a9a5b', '#7a6ff0', '#e0a325', '#d65a4a', '#7a8290'][i]} />
            {bar(4.8, y, 6.6 - (i % 3), '#444', 0.9)}
          </g>
        ))}
        {[18.5, 30, 41.5, 53].map((x, i) => folder(x, 11, i === 1))}
        {[18.5, 30].map((x) => folder(x, 23.4, false))}
        <g className="ws__drop">{folder(41.5, 23.4, false)}</g>
        <rect y="33.8" width="64" height="2.2" fill="#f3f5f8" />
        {bar(2, 34.5, 9, '#777', 0.8)}
      </>
    )
  }

  if (art === 'vision') {
    return (
      <>
        <rect width="64" height="36" fill="#14171c" />
        <rect width="64" height="3.4" fill="#22262d" />
        {bar(2, 1.2, 12, '#c4cad3', 1)}
        {windowButtons(1.7, '#aab0ba')}
        {/* the picture being read: a desk by a window */}
        <svg x="1.4" y="4.6" width="43" height="30" viewBox="0 0 43 30">
          <rect width="43" height="30" fill="#b9cbd8" />
          <rect y="20" width="43" height="10" fill="#8b6d50" />
          <rect x="3" y="2.6" width="15" height="12.6" fill="#e9f3fa" />
          <path d="M3 12.6 l4 -4 l3.4 3 l3 -4.4 l4.6 5.4 v2.6 h-15 z" fill="#7da287" />
          <path d="M10.5 2.6 v12.6 M3 8.6 h15" stroke="#fff" strokeWidth="0.7" />
          <rect x="22" y="9" width="15" height="9.6" rx="0.8" fill="#24282f" />
          <rect x="23" y="10" width="13" height="7.4" fill="#eef1f5" />
          {[11.4, 13, 14.6].map((y) => bar(24.4, y, 9, '#7b8592', 0.7))}
          <path d="M28 18.6 h3 l0.6 2.4 h-4.2 z" fill="#565c66" />
          <rect x="7" y="17" width="5" height="5.6" rx="0.8" fill="#d0683f" />
          <g fill="none" strokeWidth="0.8">
            <rect x="21" y="8" width="17" height="13.6" stroke="#4ade80" />
            <rect x="5.8" y="15.8" width="8.4" height="8" stroke="#facc15" />
          </g>
          <rect x="21" y="5.8" width="9" height="2.4" fill="#4ade80" />
          <rect x="5.8" y="13.6" width="6" height="2.4" fill="#facc15" />
          <rect y="14.4" width="43" height="0.9" fill="#fff" opacity="0.85" className="ws__scan" />
        </svg>
        {/* what was found */}
        {[6, 12.4, 18.8, 25.2].map((y, i) => (
          <g key={y}>
            <rect x="46.4" y={y - 1} width="16" height="5.4" rx="0.8" fill="#22262d" />
            <rect x="47.4" y={y} width="3.4" height="3.4" rx="0.5" fill={['#4ade80', '#facc15', '#60a5fa', '#c4cad3'][i]} opacity="0.85" />
            {bar(52, y + 0.2, 9 - i, '#c4cad3', 0.9)}
            {bar(52, y + 2.2, 6, '#79818d', 0.8)}
          </g>
        ))}
      </>
    )
  }

  if (art === 'comms') {
    return (
      <>
        <rect width="64" height="36" fill="#efeae2" />
        {/* chat list */}
        <rect width="22" height="36" fill="#fff" />
        <rect width="22" height="4.6" fill="#f0f2f5" />
        <circle cx="3" cy="2.3" r="1.3" fill="#b8c0c8" />
        <rect x="1.4" y="5.6" width="19.2" height="2.8" rx="1.4" fill="#f0f2f5" />
        {[9.6, 15.4, 21.2, 27].map((y, i) => (
          <g key={y}>
            {i === 0 ? <rect y={y} width="22" height="5.6" fill="#e6e9ec" /> : null}
            <circle cx="3.6" cy={y + 2.8} r="1.8" fill={['#e39a6b', '#7aa7d9', '#b98ad0', '#7fb58a'][i]} />
            {bar(6.8, y + 1.2, 7.6 - (i % 2) * 2, '#202c33', 1)}
            {bar(6.8, y + 3.4, 10, '#8b979f', 0.8)}
            {i && i < 3 ? <circle cx="19.4" cy={y + 3.4} r="1.1" fill="#25d366" /> : null}
          </g>
        ))}
        {/* the open conversation */}
        <rect x="22" width="42" height="4.6" fill="#008069" />
        <circle cx="25" cy="2.3" r="1.4" fill="#e39a6b" />
        {bar(27.6, 1.7, 11, '#fff', 1.1)}
        <rect x="24" y="7" width="19" height="5" rx="1.2" fill="#fff" />
        {bar(25.4, 8.4, 14, '#4a555c', 0.9)}
        {bar(25.4, 10.2, 9, '#8b979f', 0.8)}
        <rect x="41" y="13.6" width="21" height="5" rx="1.2" fill="#d9fdd3" />
        {bar(42.4, 15, 15, '#3d5240', 0.9)}
        <path d="M57 17.2 l0.8 0.8 l1.5 -1.7 M58.6 17.6 l0.4 0.4 l1.5 -1.7" fill="none" stroke="#53bdeb" strokeWidth="0.45" />
        <rect x="24" y="20.2" width="15" height="4" rx="1.2" fill="#fff" />
        {bar(25.4, 21.6, 10, '#4a555c', 0.9)}
        <g className="ws__pop">
          <rect x="36" y="25.6" width="26" height="5" rx="1.2" fill="#d9fdd3" />
          {bar(37.4, 27, 20, '#3d5240', 0.9)}
          {bar(37.4, 28.8, 12, '#6d8570', 0.8)}
        </g>
        <rect x="22" y="32" width="42" height="4" fill="#f0f2f5" />
        <rect x="27" y="32.8" width="31" height="2.4" rx="1.2" fill="#fff" />
        <circle cx="61" cy="34" r="1.3" fill="#008069" />
      </>
    )
  }

  if (art === 'computer') {
    const code: [number, number, string][][] = [
      [[0, 7, '#c586c0'], [8, 9, '#9cdcfe'], [18, 6, '#ce9178']],
      [[0, 5, '#569cd6'], [6, 11, '#dcdcaa'], [18, 4, '#d4d4d4']],
      [[3, 6, '#9cdcfe'], [10, 3, '#d4d4d4'], [14, 9, '#4ec9b0']],
      [[3, 8, '#c586c0'], [12, 12, '#9cdcfe']],
      [[6, 10, '#dcdcaa'], [17, 8, '#ce9178']],
      [[6, 7, '#9cdcfe'], [14, 5, '#b5cea8']],
      [[3, 3, '#d4d4d4']],
      [[3, 9, '#6a9955'], [13, 10, '#6a9955']],
      [[3, 6, '#c586c0'], [10, 8, '#4ec9b0']],
      [[0, 3, '#d4d4d4']],
    ]
    return (
      <>
        <rect width="64" height="36" fill="#1e1e1e" />
        <rect width="64" height="3" fill="#323233" />
        {bar(24, 1.1, 16, '#8a8a8a', 0.9)}
        {windowButtons(1.5, '#aaa')}
        <rect y="3" width="4" height="30.8" fill="#333" />
        {[5, 9, 13, 17].map((y, i) => <rect key={y} x="1.1" y={y} width="1.8" height="1.8" rx="0.4" fill={i ? '#858585' : '#fff'} />)}
        <rect x="4" y="3" width="13" height="30.8" fill="#252526" />
        {[6, 8.6, 11.2, 13.8, 16.4, 19, 21.6].map((y, i) => bar(6 + (i % 3 ? 1.6 : 0), y, 8 - (i % 4), i === 3 ? '#fff' : '#a8a8a8', 0.9))}
        <rect x="17" y="3" width="47" height="3.2" fill="#2d2d2d" />
        <rect x="17" y="3" width="13" height="3.2" fill="#1e1e1e" />
        <rect x="17" y="3" width="13" height="0.4" fill={FONT_BLUE} />
        {bar(19, 4.4, 8, '#e8e8e8', 0.9)}
        {bar(32, 4.4, 8, '#8a8a8a', 0.9)}
        {code.map((row, i) => (
          <g key={i} className={i === 5 ? 'ws__typed' : undefined}>
            {bar(18.6, 8 + i * 2.5, 1.4, '#5a5a5a', 0.9)}
            {row.map(([x, w, c]) => bar(23 + x, 8 + i * 2.5, w, c, 1.1))}
          </g>
        ))}
        <rect x="43" y="20.2" width="0.7" height="1.8" fill="#fff" className="ws__cursor" />
        <rect y="33.8" width="64" height="2.2" fill="#007acc" />
        {bar(2, 34.5, 7, '#fff', 0.8, 0.9)}
        {bar(52, 34.5, 9, '#fff', 0.8, 0.9)}
      </>
    )
  }

  if (art === 'terminal') {
    // The desktop itself, with a terminal open on it.
    return (
      <>
        <rect width="64" height="36" fill="#0c3f78" />
        <path d="M0 26 Q18 10 34 20 T64 12 V36 H0 z" fill="#1467b8" opacity="0.8" />
        <path d="M0 32 Q22 18 40 27 T64 22 V36 H0 z" fill="#38a0e8" opacity="0.55" />
        {[3, 8.4, 13.8].map((y, i) => (
          <g key={y}>
            <rect x="2.4" y={y} width="3" height="3" rx="0.6" fill={['#ffd45e', '#fff', '#8bd17c'][i]} />
            {bar(2, y + 3.6, 3.8, '#fff', 0.6, 0.85)}
          </g>
        ))}
        <rect x="10" y="4" width="50" height="25" rx="1" fill="#0c0c0c" stroke="#5a5a5a" strokeWidth="0.3" />
        <rect x="10" y="4" width="50" height="3" rx="1" fill="#2b2b2b" />
        {bar(12, 5, 11, '#ddd', 0.9)}
        {bar(12, 9, 9, '#16c60c', 1.1)}
        {bar(22, 9, 18, '#e6e6e6', 1.1)}
        {bar(12, 11.8, 30, '#8f8f8f', 1)}
        {bar(12, 14.4, 24, '#8f8f8f', 1)}
        {bar(12, 17, 5, '#16c60c', 1)}
        {bar(18, 17, 20, '#8f8f8f', 1)}
        {bar(12, 20.4, 9, '#16c60c', 1.1)}
        <rect x="22" y="20" width="1.6" height="1.9" fill="#e6e6e6" className="ws__cursor" />
        <rect y="32.6" width="64" height="3.4" fill="#e8eef6" opacity="0.92" />
        {[25, 28.4, 31.8, 35.2, 38.6].map((x, i) => (
          <rect key={x} x={x} y="33.3" width="2" height="2" rx="0.5" fill={['#0a84d6', '#ffc83d', '#25a35a', '#444b55', '#d65a4a'][i]} />
        ))}
        {bar(57, 33.9, 5, '#444', 0.8)}
      </>
    )
  }

  if (art === 'voice') {
    const wave = [2, 4.4, 7, 3.4, 8.4, 5.6, 9, 4, 7.6, 3, 6, 8.6, 4.4, 2.6, 6.8, 9, 5, 3, 7, 4]
    return (
      <>
        <rect width="64" height="36" fill="#1b1d22" />
        <rect width="64" height="4.4" fill="#2a2d34" />
        <path d="M27 1.3 v1.9 l1.7 -0.95 z" fill="#4ade80" />
        <rect x="31" y="1.4" width="1.7" height="1.7" fill="#c4cad3" />
        <circle cx="36" cy="2.25" r="1" fill="#ef4444" className="ws__cursor" />
        {bar(3, 1.7, 12, '#c4cad3', 1)}
        {bar(51, 1.7, 10, tone, 1.2)}
        {[5.4, 15.4, 25.4].map((y, t) => (
          <g key={y}>
            <rect y={y} width="11" height="9.4" fill="#262930" />
            {bar(1.6, y + 1.6, 6, '#c4cad3', 0.9)}
            <rect x="1.6" y={y + 5.4} width="7.6" height="0.7" rx="0.3" fill="#50555f" />
            <rect x={4 + t} y={y + 4.7} width="1.4" height="2.1" rx="0.5" fill="#dfe3ea" />
            <rect x="11.6" y={y} width="51.6" height="9.4" fill={['#17364a', '#3a2550', '#1d3d2c'][t]} />
            {wave.map((v, i) => {
              const a = Math.max(0.8, (v * (1 - t * 0.22) + ((i * (t + 3)) % 4) * 0.5) * 0.9)
              return (
                <rect key={i} x={12.8 + i * 2.5} y={y + 4.7 - a / 2} width="1.5" height={a} rx="0.6"
                      fill={['#5cc4ff', '#c79bff', '#6fdc8f'][t]}
                      className={t === 0 ? 'ws__bar' : undefined} style={t === 0 ? { animationDelay: `${i * -0.13}s` } : undefined} />
              )
            })}
          </g>
        ))}
        <rect x="24" y="4.6" width="0.7" height="31" fill="#fff" className="ws__play" />
      </>
    )
  }

  // research: a page of notes beside the web of what is known
  const nodes: [number, number, number, string][] = [
    [40, 11, 2.2, '#f59e0b'], [52, 8, 1.7, '#3b82f6'], [57, 18, 2, '#10b981'],
    [46, 21, 2.6, '#8b5cf6'], [36, 25, 1.7, '#ef4444'], [54, 29, 1.7, '#3b82f6'],
  ]
  return (
    <>
      <rect width="64" height="36" fill="#fbfaf7" />
      <rect width="64" height="3.4" fill="#ece9e2" />
      {bar(2, 1.2, 10, '#57534e', 1)}
      {windowButtons(1.7, '#78716c')}
      {bar(3, 6, 16, '#292524', 1.8)}
      {[10, 12.4, 14.8, 19.6, 22, 24.4, 29.2].map((y, i) => bar(3, y, [22, 20, 13, 22, 17, 21, 15][i], '#a8a29e', 1))}
      <rect x="2.4" y="18.8" width="23.4" height="2.4" fill="#fde047" opacity="0.6" />
      <rect x="28.6" y="3.4" width="0.4" height="32.6" fill="#ddd8ce" />
      <path d="M40 11 L52 8 L57 18 L46 21 L40 11 M46 21 L36 25 M46 21 L54 29 L57 18" fill="none" stroke="#a8a29e" strokeWidth="0.6" />
      {nodes.map(([cx, cy, r, c], i) => <circle key={i} cx={cx} cy={cy} r={r} fill={c} className={i === 3 ? 'ws__node' : undefined} />)}
    </>
  )
}

/** A low-profile keyboard with real rows of keys, and a mouse on its mat. */
export function Keyboard({ x, y, tone }: { x: number; y: number; tone: string }) {
  return (
    <g>
      <rect x={x + 13} y={y - 0.8} width="9" height="7.6" rx="1" fill="#17171b" opacity="0.85" />
      <rect x={x - 12.4} y={y + 0.7} width="24.8" height="6" rx="1.2" fill="#000" opacity="0.35" />
      <rect x={x - 12} y={y} width="24" height="6" rx="1.1" fill="url(#ftAlu)" stroke={INK} strokeWidth="0.45" />
      <rect x={x - 11.3} y={y + 0.6} width="22.6" height="4.8" rx="0.6" fill="#101013" />
      <rect x={x - 11.3} y={y + 0.6} width="22.6" height="4.8" rx="0.6" fill={tone} className="ws__wash" />
      {[0, 1, 2].map((r) => Array.from({ length: 13 }).map((_, i) => (
        <rect key={`${r}${i}`} x={x - 10.9 + i * 1.69} y={y + 0.9 + r * 1.15} width="1.4" height="0.88" rx="0.22" fill="#3e3e47" />
      )))}
      <rect x={x - 10.9} y={y + 4.35} width="4" height="0.8" rx="0.2" fill="#3e3e47" />
      <rect x={x - 6.4} y={y + 4.35} width="11" height="0.8" rx="0.2" fill="#4a4a54" />
      <rect x={x + 5.1} y={y + 4.35} width="5.6" height="0.8" rx="0.2" fill="#3e3e47" />
      <rect x={x + 15.6} y={y + 0.4} width="3.8" height="5.4" rx="1.9" fill="#d3d6dc" stroke={INK} strokeWidth="0.45" />
      <path d={`M${x + 17.5} ${y + 0.9} v1.7`} stroke="#6b7280" strokeWidth="0.55" strokeLinecap="round" />
    </g>
  )
}

/** A desktop PC on the floor by the desk: glass side, two lit fans. */
export function Tower({ x, y, tone }: { x: number; y: number; tone: string }) {
  return (
    <g>
      <ellipse cx={x + 6} cy={y + 22.4} rx="8.4" ry="1.8" fill="#000" opacity="0.5" />
      <rect x={x} y={y} width="12" height="22" rx="1.4" fill="#18181c" stroke={INK} strokeWidth="0.9" />
      <rect x={x + 0.5} y={y + 0.5} width="11" height="1.8" rx="0.9" fill="#4a4a54" />
      <circle cx={x + 9.6} cy={y + 1.4} r="0.55" fill={tone} className="ws__led" />
      <rect x={x + 1.3} y={y + 3.2} width="9.4" height="17.2" rx="0.8" fill="#0b0c10" stroke="#5a5a64" strokeWidth="0.35" />
      {[7.8, 15.6].map((cy) => (
        <g key={cy} transform={`translate(${x + 6} ${y + cy})`}>
          <circle r="3.3" fill="none" stroke={tone} strokeWidth="0.85" className="ws__led" />
          <g className="ws__fan">
            <path d="M0 0 Q1.2 -2.4 2.4 -1.2 M0 0 Q1.6 2 0 2.6 M0 0 Q-2.8 0.6 -2.3 -1.2" fill="none" stroke="#7d828c" strokeWidth="0.8" />
          </g>
          <circle r="0.7" fill="#3a3a42" />
        </g>
      ))}
      <path d={`M${x + 1.6} ${y + 3.6} h4 l-3.4 16.4 h-0.6 z`} fill="#fff" opacity="0.07" />
    </g>
  )
}

/* ------------------------------------------------------------------- chair -- */

/** Where the chair's own feet are, relative to its sitter's. */
export const CHAIR_DROP = 2

const materials = (green: boolean) => ({
  main: green ? 'url(#ftGreen)' : 'url(#ftLeather)',
  deep: green ? 'url(#ftGreenDeep)' : 'url(#ftLeatherDeep)',
})

/** Castors and gas lift: the part that stays put while the seat turns. */
export function ChairBase() {
  return (
    <g strokeWidth="1.2" stroke={INK}>
      <ellipse cy="0.6" rx="20" ry="5" fill="url(#ftShadow)" stroke="none" />
      <path d="M0 -6 V-1 M0 -2 L-11 0.6 M0 -2 L11 0.6 M0 -2 L-5 2.6 M0 -2 L5 2.6" stroke="#6a6a73" strokeWidth="2" strokeLinecap="round" fill="none" />
      {[[-11, 1], [11, 1], [-5, 3], [5, 3]].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="1.5" fill={INK} />
      ))}
      <rect x="-2" y="-9" width="4" height="6" fill="#85858e" stroke="none" />
    </g>
  )
}

const Armrests = () => (
  <>
    {[-18.4, 14].map((ax) => (
      <g key={ax}>
        <rect x={ax + 1.2} y="-20" width="2" height="9" fill="#6a6a73" stroke="none" />
        <rect x={ax} y="-23" width="4.4" height="5" rx="2" fill="#2a2a30" />
        <rect x={ax + 0.8} y="-22.2" width="2.8" height="1" rx="0.5" fill="#fff" opacity="0.25" stroke="none" />
      </g>
    ))}
  </>
)

/** Turned to us: an empty chair, or its owner sitting down or getting up. */
export function ChairFront({ tone, green }: { tone: string; green: boolean }) {
  const { main, deep } = materials(green)
  return (
    <g strokeWidth="1.2" stroke={INK}>
      <rect x="-15.5" y="-38" width="31" height="28" rx="8" fill={deep} />
      <rect x="-13" y="-36.4" width="26" height="24" rx="6.4" fill={main} stroke="none" />
      <path d="M-5 -34 V-15 M5 -34 V-15" stroke="#000" strokeWidth="0.9" opacity="0.22" />
      <path d="M-9 -34.4 q9 -2.6 18 0" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" opacity="0.26" />
      <rect x="-6" y="-31.6" width="12" height="1.8" rx="0.9" fill={tone} opacity="0.85" stroke="none" />
      <Armrests />
      <rect x="-14.5" y="-15.4" width="29" height="8.4" rx="4" fill={deep} />
      <rect x="-13" y="-15" width="26" height="5.4" rx="2.7" fill={main} stroke="none" />
      <rect x="-10" y="-14.2" width="20" height="1.2" rx="0.6" fill="#fff" opacity="0.2" stroke="none" />
    </g>
  )
}

/** Half way round, facing right. */
export function ChairSide({ tone, green }: { tone: string; green: boolean }) {
  const { main, deep } = materials(green)
  return (
    <g strokeWidth="1.2" stroke={INK}>
      <path d="M-13.6 -34 q0 -4 3.8 -4 q3.6 0 4 4 l1 20 q0 3 -3 3 h-2.6 q-3 0 -3.2 -3 z" fill={deep} />
      <path d="M-9.4 -36 q2.4 0.4 2.6 3 l0.9 18" fill="none" stroke="#fff" strokeWidth="1.1" opacity="0.2" />
      <rect x="-12.6" y="-31.4" width="2" height="7" rx="1" fill={tone} opacity="0.85" stroke="none" />
      <rect x="-10.4" y="-15.4" width="23" height="8" rx="3.8" fill={deep} />
      <rect x="-9" y="-15" width="20.4" height="4.6" rx="2.3" fill={main} stroke="none" />
    </g>
  )
}

/** Turned to the desk: we see the back of it, over whoever is sitting in it. */
export function ChairBack({ tone, green }: { tone: string; green: boolean }) {
  const { main, deep } = materials(green)
  return (
    <g strokeWidth="1.2" stroke={INK}>
      <rect x="-13.5" y="-14" width="27" height="6.4" rx="3.2" fill={deep} />
      <Armrests />
      <rect x="-15" y="-33" width="30" height="24.6" rx="7.6" fill={deep} />
      <rect x="-13.2" y="-31.4" width="26.4" height="21.4" rx="6.4" fill={main} stroke="none" />
      <rect x="-10.4" y="-28.4" width="20.8" height="13" rx="4" fill="#000" opacity="0.17" stroke="none" />
      <path d="M-9.4 -30 q9.4 -2.2 18.8 0" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" opacity="0.26" />
      <rect x="-6" y="-26" width="12" height="1.8" rx="0.9" fill={tone} opacity="0.9" stroke="none" />
      <path d="M-2.6 -14 h5.2 l0.8 5.6 h-6.8 z" fill="#4a4a54" strokeWidth="0.9" />
    </g>
  )
}

/** An empty chair, waiting for its owner. */
export function EmptyChair({ tone, green = false }: { tone: string; green?: boolean }) {
  return (
    <>
      <ChairBase />
      <ChairFront tone={tone} green={green} />
    </>
  )
}
