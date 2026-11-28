// The original soundtrack: 14 tracks by Red Nebula. Each one is unlocked by something the player does and is
// then kept forever (the record shelf / turntable shows the collection).
import DUR from './ost-durations.json'

export type Unlock = 'start' | 'world' | 'lamp' | 'ranked' | 'crisis' | 'win' | 'loss' | 'codex' | 'ending'
export interface Track {
  no: number; title: string; genre: string
  /** what it scores */ role: string
  unlock: Unlock; world?: string
  /** loops while its scene lasts (the ending theme plays once) */ loop: boolean
  /** running time in seconds (measured from the master) */ dur: number
}
const d = (no: number) => (DUR as Record<string, number>)[String(no).padStart(2, '0')] ?? 0
export const COMPOSER = 'Red Nebula'
export const OST: Track[] = [
  { no: 1, title: '衝', genre: 'Noir Jazz', role: '메인 테마', unlock: 'start', loop: true, dur: d(1) },
  { no: 2, title: 'The First Law', genre: 'Minimalist Jazz', role: '밤의 실험실', unlock: 'world', world: 'lab', loop: true, dur: d(2) },
  { no: 3, title: 'Drift', genre: 'Bossa Nova / Brazilian Jazz', role: '해 질 녘의 바다', unlock: 'world', world: 'sea', loop: true, dur: d(3) },
  { no: 4, title: 'Nocturne', genre: 'Ambient Jazz Fusion', role: '달빛 구름 위', unlock: 'world', world: 'clouds', loop: true, dur: d(4) },
  { no: 5, title: 'Absolute Zero', genre: 'Nordic Jazz / Neoclassical', role: '오로라 빙원', unlock: 'world', world: 'aurora', loop: true, dur: d(5) },
  { no: 6, title: 'Inertia', genre: 'Progressive Jazz / IDM', role: '행성 궤도', unlock: 'world', world: 'orbit', loop: true, dur: d(6) },
  { no: 7, title: 'Beyond Causality', genre: 'Avant-garde Electronica', role: 'WR 104 바람개비 성운', unlock: 'world', world: 'wr104', loop: true, dur: d(7) },
  { no: 8, title: 'Lights Out', genre: 'Dark Jazz', role: '전등을 낮췄을 때', unlock: 'lamp', loop: true, dur: d(8) },
  { no: 9, title: 'Gambit', genre: 'Hard Bop / Post-Bop', role: '랭킹전', unlock: 'ranked', loop: true, dur: d(9) },
  { no: 10, title: 'Sudden Death', genre: 'Dark Bebop', role: '시간이 없을 때, 판이 무너질 때', unlock: 'crisis', loop: true, dur: d(10) },
  { no: 11, title: 'Checkmate', genre: 'Big Band Swing', role: '승리', unlock: 'win', loop: true, dur: d(11) },
  { no: 12, title: 'Rematch', genre: 'Cool Jazz / Ballad', role: '패배', unlock: 'loss', loop: true, dur: d(12) },
  { no: 13, title: 'Paradox', genre: 'Experimental Chamber Jazz', role: '보너스 트랙', unlock: 'codex', loop: true, dur: d(13) },
  { no: 14, title: 'After the Last Move', genre: 'Cinematic Chamber Jazz', role: '엔딩 테마', unlock: 'ending', loop: false, dur: d(14) },
]
export const trackFor = (world: string) => OST.find(t => t.world === world)?.no ?? 2
export const fmtDur = (s: number) => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0')
