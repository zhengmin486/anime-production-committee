import { describe, expect, it } from 'vitest'
import { compositeSCenti, projectSizeBucket, supervisorCandidates } from './supervisorEligibility'
import type { V4GameState, V4Offer, V4Staff, V4Scale } from './v4Types'

const thresholdByScale: Record<V4Scale, readonly [number, number, number]> = {
  short: [25, 40, 50],
  ova: [0, 45, 55],
  tv: [45, 55, 65],
  movie: [50, 62, 72],
}

function staff(id: string, score: number, patch: Partial<V4Staff> = {}): V4Staff {
  const abilities = {
    planning: score,
    direction: score,
    original_art: score,
    animation: score,
    photography: score,
    sound: score,
    coordination: score,
  }
  return {
    id, name: id, role: 'director', employment: 'core', abilities,
    experience: { planning: 0, direction: 0, original_art: 0, animation: 0, photography: 0, sound: 0, coordination: 0 },
    potential: { planning: 100, direction: 100, original_art: 100, animation: 100, photography: 100, sound: 100, coordination: 100 },
    revealed_potential: { planning: false, direction: false, original_art: false, animation: false, photography: false, sound: false, coordination: false },
    talent_type: 'steady', weekly_salary: 0, signing_fee: 0, fatigue: 0, morale: 0,
    departure_warning: false, assignment_work_id: null, last_participation: null, temporary_contract: null,
    ...patch,
  } as V4Staff
}

function stateWith(staffList: V4Staff[]): V4GameState {
  return { staff: staffList, works: [] } as unknown as V4GameState
}

function offer(scale: V4Scale, workloadScalePermille?: number): V4Offer {
  return {
    id: 'offer', name: '作品', source: 'market', scale,
    ...(workloadScalePermille === undefined ? {} : { workload_scale_permille: workloadScalePermille }),
  } as V4Offer
}

describe('接企划监督候选资格', () => {
  it('与 Runtime 一样按作品类型和实际规模档使用监督门槛', () => {
    for (const scale of ['short', 'ova', 'tv', 'movie'] as const) {
      for (let size = 0; size < 3; size += 1) {
        const threshold = thresholdByScale[scale][size]
        const below = threshold > 0 ? staff('below', threshold - 1) : null
        const at = staff('at', threshold)
        const candidates = supervisorCandidates(
          stateWith(below ? [below, at] : [at]),
          offer(scale, [899, 1000, 1101][size]),
        )
        expect(candidates.map((candidate) => candidate.id), `${scale} size=${size}`).toEqual(['at'])
      }
    }
  })

  it('规模边界与 Runtime 的 project_size_bucket 完全一致', () => {
    expect(projectSizeBucket(899)).toBe(0)
    expect(projectSizeBucket(900)).toBe(1)
    expect(projectSizeBucket(1100)).toBe(1)
    expect(projectSizeBucket(1101)).toBe(2)
    expect(projectSizeBucket()).toBe(1)
  })

  it('缺少 workload_scale_permille 时按 Runtime 的 1000 缺省值走中档', () => {
    const at55 = staff('at55', 55)
    const below55 = staff('below55', 54)
    expect(supervisorCandidates(stateWith([at55, below55]), offer('tv')).map((item) => item.id)).toEqual(['at55'])
  })

  it('演出职业仅可担任短篇 / OVA 监督', () => {
    const performer = staff('performer', 100, { role: '演出' })
    expect(supervisorCandidates(stateWith([performer]), offer('short', 1000))).toHaveLength(1)
    expect(supervisorCandidates(stateWith([performer]), offer('ova', 1000))).toHaveLength(1)
    expect(supervisorCandidates(stateWith([performer]), offer('tv', 1000))).toHaveLength(0)
    expect(supervisorCandidates(stateWith([performer]), offer('movie', 1000))).toHaveLength(0)
  })

  it('只列正式、未归属且不在强制休养中的候选', () => {
    const valid = staff('valid', 100)
    const temporary = staff('temporary', 100, { employment: 'temporary' })
    const assigned = staff('assigned', 100, { assignment_work_id: 'another-work' })
    const resting = staff('resting', 100, { forced_rest_weeks: 1 })
    expect(supervisorCandidates(stateWith([valid, temporary, assigned, resting]), offer('tv')).map((item) => item.id))
      .toEqual(['valid'])
  })

  it('综合 S 分使用 Runtime 的整数截断口径', () => {
    const abilities = { planning: 1, direction: 2, original_art: 3, animation: 4, photography: 5, sound: 6, coordination: 7 }
    expect(compositeSCenti(abilities)).toBe(468)
  })
})
