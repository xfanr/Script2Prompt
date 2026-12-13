import { shotNodeTypes, projectDocument, shotDocumentSchema, type ShotDocument } from './shotDocument'

export function readShotClipboard(text: string, mode: 'paste' | 'source' = 'paste'): ShotDocument | string | undefined {
  if (!text.trimStart().startsWith('[')) return
  let value
  try { value = JSON.parse(text) }
  catch (error) {
    if (mode !== 'source') return
    return 'JSON 语法错误，' + (error as SyntaxError).message
  }

  // The source dialog accepts all arrays. Ordinary paste needs a recognizable node.
  if (mode === 'paste' && !value.some((item: unknown) => typeof item === 'object' && item && 'type' in item
    && typeof item.type === 'string' && shotNodeTypes.has(item.type)
    && (item.type === 'reference' || item.type === 'comment' ? 'value' in item
      : item.type === 'presetStart' || item.type === 'presetEnd' || 'content' in item))) return
  return readShotDocument(value)
}

export function readShotDocument(value: unknown): ShotDocument | string {
  const parsed = shotDocumentSchema.safeParse(value)
  if (!parsed.success) {
    // Each node is a union of plain text and a typed object. Follow the object branch.
    let issue = parsed.error.issues[0]
    const path = [...issue.path]
    while (issue.code === 'invalid_union' && issue.errors[1]?.length) {
      issue = issue.errors[1][0]
      path.push(...issue.path)
    }
    const labels: Record<string, string> = { shot: '镜头', firstFrame: '首帧', paragraph: '段落', dialogue: '台词', action: '演出', reference: '引用' }
    let node = value
    const location = path.map(key => {
      node = node && typeof node === 'object' ? Reflect.get(node, key) : undefined
      if (typeof key === 'number') {
        const type = node && typeof node === 'object' && 'type' in node ? String(node.type) : ''
        return '第 ' + (key + 1) + ' 项' + (labels[type] ?? '')
      }
      return String(key)
    }).join(' → ')
    const field = path.at(-1)
    if (issue.code === 'unrecognized_keys') return location + ' 包含未知字段 ' + issue.keys.join('、')
    if (field === 'speed') return location + ' 必须是 4～8 的整数'
    if (field === 'duration') return location + ' 应为非负秒数，台词时长最多保留一位小数'
    if (field === 'type') return location + ' 不支持此节点类型'
    if (field === 'content') return location + ' 应填写有效的内容数组'
    return location + ' 的格式或字段值无效'
  }
  try {
    projectDocument(parsed.data)
    return parsed.data
  }
  catch (error) {
    return error instanceof Error ? error.message : '分镜源码格式无效'
  }
}
