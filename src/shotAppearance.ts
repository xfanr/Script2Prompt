export const shotColorRules = [
  { key: 'editor-background', label: '编辑器底色', sample: '林晚走进客厅。', kind: 'fill', light: '#fafcff', dark: '#191919' },
  { key: 'editor-text', label: '正文字色', sample: '林晚走进客厅。', kind: 'text', light: '#303133', dark: '#e5eaf3' },
  { key: 'dialogue', label: '台词底色', sample: '我已经到了。', kind: 'fill', light: '#ebf3fe', dark: '#181f2b' },
  { key: 'character-with-voice', label: '角色名（音色开启）', sample: '林晚', kind: 'fill', light: '#9dc1fb', dark: '#274c86' },
  { key: 'character-without-voice', label: '角色名（音色关闭、群像）', sample: '宾客', kind: 'fill', light: '#c8c9cc', dark: '#525457' },
  { key: 'voice-marker', label: 'OS / VO', sample: 'VO', kind: 'fill', light: '#f8e3c5', dark: '#533f20' },
  { key: 'phone-voice-marker', label: '手机 VO', sample: '手机VO（焦急）', kind: 'fill', light: '#f8e3c5', dark: '#533f20' },
  { key: 'manual-reference', label: '素材引用', sample: '[雨伞]', kind: 'fill', light: '#f8e3c5', dark: '#533f20' },
  { key: 'note-brackets', label: '注释 / 首帧括号', sample: '【【　】】', kind: 'fill', light: '#f8e3c5', dark: '#533f20' },
  { key: 'note-text', label: '注释 / 首帧字色', sample: '拍摄备注', kind: 'text', light: '#909399', dark: '#a3a6ad' },
  { key: 'dialogue-underline', label: '台词计时下划线', sample: '我已经到了。', kind: 'line', light: '#3a83f7', dark: '#3a83f7' },
  { key: 'action-underline', label: '动作计时下划线', sample: '她推开门。', kind: 'line', light: '#e6a23c', dark: '#e6a23c' },
  { key: 'selection', label: '鼠标拖选底色', sample: '选中的文字', kind: 'fill', light: '#d8e6fd', dark: '#1c2a41' },
  { key: 'context', label: '分镜衔接底色', sample: '上一条分镜正文', kind: 'fill', light: '#ebedf0', dark: '#39393a' },
] as const

export type ShotColorKey = typeof shotColorRules[number]['key']
export type ShotColors = Partial<Record<ShotColorKey, string>>
type Palette = Record<ShotColorKey, string>
type RGB = [number, number, number]

export function normalizeShotColors(value: unknown): ShotColors {
  if (!value || typeof value !== 'object') return {}
  const saved = value as Record<string, unknown>
  const colors: ShotColors = {}
  for (const { key, light } of shotColorRules) {
    const color = saved[key]
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) continue
    if (color.toLowerCase() !== light) colors[key] = color.toLowerCase()
  }
  return colors
}

function rgb(hex: string): RGB {
  const value = Number.parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}

function hex(channels: number[]) {
  return '#' + channels.map(channel => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, '0')).join('')
}

function luminance(color: string) {
  const [r, g, b] = rgb(color).map(channel => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ensureDarkContrast(color: string, against: string, kind: 'fill' | 'text' | 'line') {
  const other = luminance(against) + 0.05
  const minimum = kind === 'line' ? 3 : 4.5
  const channels = rgb(color)
  const endpoint = kind === 'fill' ? 0 : 255
  for (let step = 0; step <= 20; step++) {
    const adjusted = hex(channels.map(channel => channel + (endpoint - channel) * step / 20))
    const own = luminance(adjusted) + 0.05
    const ratio = kind === 'fill' ? other / own : own / other
    if (ratio >= minimum) return adjusted
  }
  return endpoint === 0 ? '#000000' : '#ffffff'
}

export function resolveShotColors(overrides: ShotColors): { light: Palette; dark: Palette } {
  const light = Object.fromEntries(shotColorRules.map(rule => [rule.key, overrides[rule.key] ?? rule.light])) as Palette
  const dark = Object.fromEntries(shotColorRules.map(rule => {
    if (!overrides[rule.key]) return [rule.key, rule.dark]
    const lightBase = rgb(rule.light)
    const darkBase = rgb(rule.dark)
    return [rule.key, hex(rgb(light[rule.key]).map((channel, index) => channel + darkBase[index] - lightBase[index]))]
  })) as Palette

  // Keep the existing theme pairs. For edits, make the calculated dark colors readable.
  if (overrides['editor-text']) dark['editor-text'] = ensureDarkContrast(dark['editor-text'], '#525457', 'text')
  if (overrides['note-text']) dark['note-text'] = ensureDarkContrast(dark['note-text'], '#533f20', 'text')
  for (const { key, kind } of shotColorRules) {
    if (!overrides[key]) continue
    if (kind === 'fill') {
      dark[key] = ensureDarkContrast(dark[key], dark[key === 'note-brackets' ? 'note-text' : 'editor-text'], 'fill')
    } else if (kind === 'line') {
      const background = key === 'dialogue-underline' ? 'dialogue' : 'editor-background'
      dark[key] = ensureDarkContrast(dark[key], dark[background], 'line')
    }
  }
  return { light, dark }
}
