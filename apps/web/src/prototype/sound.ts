/* 演出音效：全部用 Web Audio 现场合成，不引入音频素材。
   音量刻意压得很低（0.05 量级），是「有反馈」而不是「有音效」。 */

let context: AudioContext | null = null

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!context) context = new Ctor()
  if (context.state === 'suspended') void context.resume()
  return context
}

/** 场记板合上：短促的低频木质撞击，靠快速衰减做出「咔」的实感。 */
export function playSlate(volume: number) {
  const ctx = ensureContext()
  if (!ctx || volume <= 0) return
  const now = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(220, now)
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.09)
  filter.type = 'lowpass'
  filter.frequency.value = 1400
  gain.gain.setValueAtTime(volume, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11)
  osc.connect(filter).connect(gain).connect(ctx.destination)
  osc.start(now)
  osc.stop(now + 0.12)
}

/** 现金变化：进账两音上滑，支出一下下沉，靠方向区分盈亏。 */
export function playCash(volume: number, rising: boolean) {
  const ctx = ensureContext()
  if (!ctx || volume <= 0) return
  const now = ctx.currentTime
  const notes = rising ? [660, 880] : [440]
  notes.forEach((frequency, index) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const start = now + index * 0.055
    osc.type = 'sine'
    osc.frequency.setValueAtTime(frequency, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16)
    osc.connect(gain).connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.18)
  })
}

const STORAGE_KEY = 'apc.weekShow.sound'
const DEFAULT_VOLUME = 0.05

export function readSoundEnabled(): boolean {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored === null ? true : stored === '1'
  } catch { return true }
}

export function writeSoundEnabled(enabled: boolean) {
  try { window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0') } catch { /* 隐私模式下静默 */ }
}

export function soundVolume(enabled: boolean): number {
  return enabled ? DEFAULT_VOLUME : 0
}
