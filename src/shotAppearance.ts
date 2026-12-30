export const defaultShotKeywords = '红着、泛红、红了、涨红、通红、微红、面红耳赤、红透、发红、脸红、赤红、一白、发白、惨白、煞白、国家、国产'

export function shotKeywordPattern(keywords: string) {
  const words = keywords.split(/[、，,\r\n]/).map(word => word.trim()).filter(Boolean)
  if (!words.length) return
  const pattern = [...new Set(words)].sort((a, b) => b.length - a.length)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return new RegExp(pattern, 'g')
}

export const shotColorRules = [
  { key: 'editor-background', label: '编辑器底色', sample: '林晚走进客厅。', kind: 'fill', defaultColor: '#fafcff' },
  { key: 'editor-text', label: '正文字色', sample: '林晚走进客厅。', kind: 'text', defaultColor: '#303133' },
  { key: 'voice-marker', label: 'OS / VO', sample: 'VO', kind: 'fill', defaultColor: '#f8e3c5' },
  { key: 'phone-voice-marker', label: '手机 VO', sample: '手机VO（焦急）', kind: 'fill', defaultColor: '#f8e3c5' },
  { key: 'parentheses-text', label: '括号字色', sample: '（看向门外）', kind: 'text', defaultColor: '#606266' },
  { key: 'note-text', label: '注释字色', sample: '/* 拍摄备注 */', kind: 'text', defaultColor: '#909399' },
  { key: 'selection', label: '选中底色', sample: '选中的文字', kind: 'fill', defaultColor: '#e5efff' },
  { key: 'keyword-background', label: '关键词底色', sample: '泛红', kind: 'fill', defaultColor: '#f5222d' },
] as const

export type ShotColorKey = typeof shotColorRules[number]['key']
export type ShotColors = Partial<Record<ShotColorKey, string | null>>

export function normalizeShotColors(value: unknown): ShotColors {
  if (!value || typeof value !== 'object') return {}
  const saved = value as Record<string, unknown>
  const colors: ShotColors = {}
  for (const { key, defaultColor } of shotColorRules) {
    const color = saved[key]
    if (color === null) colors[key] = null
    else if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) && color.toLowerCase() !== defaultColor) {
      colors[key] = color.toLowerCase()
    }
  }
  return colors
}

export function resolveShotColors(overrides: ShotColors) {
  const colors = Object.fromEntries(shotColorRules.map(({ key, kind, defaultColor }) => {
    const color = key === 'selection' ? overrides[key] ?? defaultColor : overrides[key]
    return [key, color === null ? (kind === 'text' ? 'inherit' : 'transparent') : color ?? defaultColor]
  })) as Record<ShotColorKey, string>
  return colors
}
