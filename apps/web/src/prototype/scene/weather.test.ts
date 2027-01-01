import { describe, expect, it } from 'vitest'
import { weatherForWeek } from './weather'

describe('#369 办公室天气表现', () => {
  it('同一周反复取值一致（确定性，刷新不跳变）', () => {
    for (let week = 1; week <= 60; week++) {
      expect(weatherForWeek(week)).toBe(weatherForWeek(week))
    }
  })

  it('相邻两周不重复，每次推进都会换一种天气', () => {
    for (let week = 1; week < 200; week++) {
      expect(weatherForWeek(week + 1)).not.toBe(weatherForWeek(week))
    }
  })

  it('三种天气都会出现，且分布大致均匀', () => {
    const counts = { day: 0, overcast: 0, rain: 0 }
    for (let week = 1; week <= 120; week++) counts[weatherForWeek(week)]++
    expect(counts.day).toBeGreaterThan(25)
    expect(counts.overcast).toBeGreaterThan(25)
    expect(counts.rain).toBeGreaterThan(25)
  })

  it('周号异常时收敛到第一周，不产生非法值', () => {
    expect(weatherForWeek(0)).toBe(weatherForWeek(1))
    expect(weatherForWeek(-5)).toBe(weatherForWeek(1))
  })
})
