/* 工作室名字：玩家自定，存在本地。
   只保存一个短名，分隔符和空白都压成单个空格；没存过就回落到数据里的公司名。 */

const KEY = 'apc-studio-name'
export const STUDIO_NAME_MAX = 12

export function readStudioName(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const clean = cleanStudioName(raw)
    return clean || null
  } catch {
    return null
  }
}

export function writeStudioName(name: string): string | null {
  const clean = cleanStudioName(name)
  if (!clean) return null
  try {
    window.localStorage.setItem(KEY, clean)
  } catch {
    /* 隐私模式下写不进去也不影响本局显示 */
  }
  return clean
}

export function cleanStudioName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, STUDIO_NAME_MAX)
}
