import mapData from './professionMap.generated.json'

type FitKey = 'primary' | 'support'

type ProfessionMapData = {
  schema_version: number
  coefficients: { primary_permille: number; support_permille: number }
  professions: string[]
  role_aliases: Record<string, string>
  work_items: Record<string, string[]>
}

const data = mapData as ProfessionMapData

const byAbility: Record<string, string> = {
  planning: '脚本', direction: '演出', drawing: '作画',
  animation: '作画', management: '监督', postproduction: '摄影',
}

export function professionFit(itemKey: string, role: string, ability: string): FitKey {
  const normalized = data.role_aliases[role] ?? role
  const listed = data.work_items[itemKey]
  if (listed) return listed.includes(normalized) ? 'primary' : 'support'
  return byAbility[ability] === normalized ? 'primary' : 'support'
}

export function professionFitCounts<T extends { key: string; ability: string }>(items: T[], role: string) {
  let primary = 0
  let support = 0
  for (const item of items) {
    if (professionFit(item.key, role, item.ability) === 'primary') primary += 1
    else support += 1
  }
  return { primary, support }
}

// 协力经验系数：镜像 kernel.cpp 的 `kAssistExperiencePermille`（[M7_TEMP] 750‰）。
// 仅供文案回显，不参与任何结算；改这里必须同步改内核，不得让它变成第二套规则
// （2026-12-04 zm 裁决，#63：旧 800‰ 副本以此为准同步）。
export const supportPermille = data.coefficients.support_permille
