import { DIALOGUE_SPEECH_RATES, type DialogueSpeechRate, type ShotInlineBlock } from './types'

export function normalizeDialogueSpeechRate(value: unknown): DialogueSpeechRate {
  return typeof value === 'string' && Object.hasOwn(DIALOGUE_SPEECH_RATES, value) ? value as DialogueSpeechRate : 'medium'
}

export function normalizeShotInlineBlocks(value: unknown, text: string): ShotInlineBlock[] {
  if (!Array.isArray(value)) return []
  const blocks: ShotInlineBlock[] = []
  for (const block of value) {
    if (!block || !Number.isInteger(block.from) || !Number.isInteger(block.to)
      || block.from < 0 || block.to <= block.from || block.to > text.length) continue
    const content = text.slice(block.from, block.to)
    if (block.kind === 'dialogue' && content.trim() && !/[\r\n]/.test(content)) {
      const speechRate = normalizeDialogueSpeechRate(block.speechRate)
      blocks.push({ kind: 'dialogue', from: block.from, to: block.to, speechRate })
    } else if (block.kind === 'reference' && /^\[[^\[\]\r\n]+\]$/.test(content)) {
      blocks.push({ kind: 'reference', from: block.from, to: block.to, ...(block.showPrefix === false ? { showPrefix: false as const } : {}) })
    } else if (block.kind === 'preset-timing' && content.trim()) {
      blocks.push({ kind: 'preset-timing', from: block.from, to: block.to })
    }
  }
  const ends = { dialogue: -1, reference: -1, 'preset-timing': -1 }
  return blocks.sort((a, b) => a.from - b.from).filter(block => {
    if (block.from < ends[block.kind]) return false
    ends[block.kind] = block.to
    return true
  })
}

export function shotReferenceRanges(text: string, blocks?: ShotInlineBlock[]) {
  if (!text.includes('[')) return []
  const references = blocks && new Set(blocks.filter(block => block.kind === 'reference').map(block => block.from))
  return [...text.matchAll(/\[([^\[\]\r\n]+)\]/g)].flatMap(match => {
    const label = match[1].trim()
    const from = match.index
    return label && (!references || references.has(from)) ? [{ from, to: from + match[0].length, label }] : []
  })
}

export function protectLiteralShotReferences(text: string, blocks?: ShotInlineBlock[], forPrompt = false) {
  if (!blocks || !text.includes('[')) return text
  const positions = new Set(shotReferenceRanges(text, blocks).map(reference => reference.from))
  const hiddenPrefixes = forPrompt ? new Set(blocks.filter(block => block.kind === 'reference' && block.showPrefix === false).map(block => block.from)) : undefined
  // Keep both bracket substitutions the same length so shot timing and linked text can reuse source offsets.
  return text.replace(/\[([^\[\]\r\n]+)\]/g, (match, label: string, from: number) => {
    if (!positions.has(from)) return '\uE000' + label + '\uE001'
    return hiddenPrefixes?.has(from) ? '\uE002' + label + ']' : match
  })
}

export function restoreLiteralShotReferences(text: string) {
  return text.replace(/\uE000([^\uE000\uE001\r\n]*)\uE001/g, '[$1]')
}
