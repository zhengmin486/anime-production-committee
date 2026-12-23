/* 与服务端 apc-minimal-replay-v1 同源的客户端回放。
   算法必须与服务端保持位级一致：FNV-1a 文本哈希、splitmix64 坐标随机、规范化 JSON 与 SHA-256。 */

export const MINIMAL_REPLAY_PROTOCOL = 'apc-minimal-replay-v1'
export const MINIMAL_REPLAY_RULES_VERSION = 'v4-minimal-1'
export const MINIMAL_REPLAY_WEEKS = 12

export type ReplayAction = 'produce' | 'train' | 'market' | 'rest'

export interface ReplayOperation {
  week: number
  op: 'advance_week'
  action: ReplayAction
}

export interface MinimalReplayState {
  protocol: string
  rules_version: string
  seed: number
  week: number
  score: number
  quality: number
  fans: number
  actions: ReplayAction[]
}

export interface MinimalReplayResult {
  score: number
  week: number
  resultHash: string
  state: MinimalReplayState
}

export interface ReplayPreset {
  id: string
  label: string
  note: string
  actions: ReplayAction[]
}

const MASK64 = (1n << 64n) - 1n
const MASK32 = 0xFFFFFFFF
const C1 = 0x9E3779B97F4A7C15n
const C2 = 0xC2B2AE3D27D4EB4Fn
const C3 = 0x165667B19E3779F9n
const C4 = 0x27D4EB2F165667C5n
const C5 = 0x9E3779B185EBCA87n
const SPLIT1 = 0xBF58476D1CE4E5B9n
const SPLIT2 = 0x94D049BB133111EBn

const utf8 = (text: string): Uint8Array => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text)
  const bytes: number[] = []
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i)
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F))
    else if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1)
      code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00)
      i += 1
      bytes.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F))
    } else bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F))
  }
  return Uint8Array.from(bytes)
}

export function hashText(text: string): number {
  let value = 0x811c9dc5 | 0
  for (const byte of utf8(text)) value = Math.imul(value ^ byte, 0x01000193) | 0
  return value >>> 0
}

const mul64 = (left: bigint, right: bigint): bigint => (left * right) & MASK64

function splitmix64(value: bigint): bigint {
  let next = (value + C1) & MASK64
  next = mul64(next ^ (next >> 30n), SPLIT1)
  next = mul64(next ^ (next >> 27n), SPLIT2)
  return (next ^ (next >> 31n)) & MASK64
}

export function draw(seed: number, week: number, stream: number, purpose: number, index: number): number {
  let mixed = C1
  mixed = (mixed ^ mul64(BigInt(seed >>> 0), C1)) & MASK64
  mixed = (mixed ^ mul64(BigInt(week >>> 0), C2)) & MASK64
  mixed = (mixed ^ mul64(BigInt(stream >>> 0), C3)) & MASK64
  mixed = (mixed ^ mul64(BigInt(purpose >>> 0), C4)) & MASK64
  mixed = (mixed ^ mul64(BigInt(index >>> 0), C5)) & MASK64
  return Number((splitmix64(mixed) >> 32n) & BigInt(MASK32))
}

export const drawBelow = (seed: number, week: number, stream: number, purpose: number, index: number, bound: number): number =>
  bound <= 0 ? 0 : draw(seed, week, stream, purpose, index) % bound

export type CanonicalValue = null | boolean | number | string | CanonicalValue[] | { [key: string]: CanonicalValue }

export function canonicalJson(value: CanonicalValue): string {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error('规范化 JSON 只允许安全整数。')
    return String(value)
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

const SHA256_CONSTANTS = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

const rotr = (value: number, bits: number): number => (value >>> bits) | (value << (32 - bits))

export function sha256Hex(text: string): string {
  const bytes = utf8(text)
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  const bitLength = bytes.length * 8
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000), false)
  view.setUint32(padded.length - 4, bitLength >>> 0, false)

  const hash = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  const w = new Uint32Array(64)
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false)
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let a = hash[0]; let b = hash[1]; let c = hash[2]; let d = hash[3]
    let e = hash[4]; let f = hash[5]; let g = hash[6]; let h = hash[7]
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + s1 + ch + SHA256_CONSTANTS[i] + w[i]) >>> 0
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (s0 + maj) >>> 0
      h = g; g = f; f = e; e = (d + temp1) >>> 0
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0
    }
    hash[0] = (hash[0] + a) >>> 0; hash[1] = (hash[1] + b) >>> 0
    hash[2] = (hash[2] + c) >>> 0; hash[3] = (hash[3] + d) >>> 0
    hash[4] = (hash[4] + e) >>> 0; hash[5] = (hash[5] + f) >>> 0
    hash[6] = (hash[6] + g) >>> 0; hash[7] = (hash[7] + h) >>> 0
  }
  return Array.from(hash, (value) => value.toString(16).padStart(8, '0')).join('')
}

export function operationsFromActions(actions: readonly ReplayAction[]): ReplayOperation[] {
  return actions.map((action, index) => ({ week: index + 1, op: 'advance_week', action }))
}

export function minimalReplay(seed: number, operations: readonly ReplayOperation[]): MinimalReplayResult {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > MASK32) throw new Error('seed 必须是 0–4294967295 的整数。')
  if (!Array.isArray(operations) || operations.length !== MINIMAL_REPLAY_WEEKS) {
    throw new Error(`操作序列必须恰好包含 ${MINIMAL_REPLAY_WEEKS} 周。`)
  }
  let score = 0
  let quality = 0
  let fans = 0
  const actions: ReplayAction[] = []
  const productionPurpose = hashText('weekly_production')
  const marketPurpose = hashText('weekly_market')
  const eventPurpose = hashText('weekly_event')

  for (let week = 1; week <= MINIMAL_REPLAY_WEEKS; week += 1) {
    const entry = operations[week - 1]
    if (!entry || entry.op !== 'advance_week' || entry.week !== week || !['produce', 'train', 'market', 'rest'].includes(entry.action)) {
      throw new Error(`第 ${week} 周操作无效。`)
    }
    const base = drawBelow(seed, week, 1, productionPurpose, 0, 1000)
    const market = drawBelow(seed, week, 4, marketPurpose, 0, 1000)
    const event = drawBelow(seed, week, 3, eventPurpose, 0, 1000)
    if (entry.action === 'produce') {
      score += 100 + Math.floor(base / 2) + Math.floor(quality / 10)
      quality += 2 + (base % 5)
      fans += 1 + (market % 3)
    } else if (entry.action === 'train') {
      quality += 5 + (base % 5)
      score += 20 + Math.floor(quality / 5)
    } else if (entry.action === 'market') {
      score += 30 + Math.floor(market / 2) + Math.floor(fans / 2)
      fans += 5 + (market % 5)
    } else {
      score += 10
      quality = Math.max(0, quality - 1)
      fans += 1
    }
    if (event < 100) score += 15
    actions.push(entry.action)
  }

  const state: MinimalReplayState = {
    protocol: MINIMAL_REPLAY_PROTOCOL,
    rules_version: MINIMAL_REPLAY_RULES_VERSION,
    seed,
    week: MINIMAL_REPLAY_WEEKS,
    score,
    quality,
    fans,
    actions,
  }
  const resultHash = sha256Hex(canonicalJson(state as unknown as CanonicalValue))
  return { score, week: MINIMAL_REPLAY_WEEKS, resultHash, state }
}

const REFERENCE_ACTIONS: ReplayAction[] = [
  'produce', 'train', 'produce', 'market', 'produce', 'rest',
  'produce', 'train', 'market', 'produce', 'rest', 'produce',
]

export const REPLAY_PRESETS: ReplayPreset[] = [
  { id: 'steady', label: '稳健制作', note: '制作与训练交替，适合长期产出', actions: REFERENCE_ACTIONS },
  { id: 'train', label: '训练优先', note: '前六周集中训练，后六周制作兑现', actions: [
    'train', 'train', 'train', 'train', 'train', 'train', 'produce', 'produce', 'produce', 'produce', 'produce', 'produce'] },
  { id: 'market', label: '市场导向', note: '先做市场积累粉丝，再转制作', actions: [
    'market', 'market', 'market', 'produce', 'produce', 'market', 'produce', 'market', 'produce', 'produce', 'produce', 'produce'] },
  { id: 'rest', label: '休整节奏', note: '低强度轮换，保证质量不崩', actions: [
    'produce', 'rest', 'produce', 'train', 'produce', 'rest', 'market', 'produce', 'train', 'produce', 'rest', 'produce'] },
]