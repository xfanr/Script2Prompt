import type { ShotInlineBlock } from './types'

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
