import type { ShotInlineBlock } from './types'

export const FIRST_FRAME_SECONDS = 0.5
const ANNOTATION_PATTERN = /\/\*([\s\S]*?)\*\/|【【([\s\S]*?)】】/gu

export function attachFirstFrameLineReferences(text: string, blocks?: ShotInlineBlock[]) {
  const frame = text.matchAll(ANNOTATION_PATTERN).next().value
  if (!frame || frame.index !== text.search(/\S/u)) return text

  const end = frame.index + frame[0].length
  const suffix = /^[^\S\r\n]*(?:(?:[\[\uE002][^\[\]\uE002\r\n]+\]|[@＠])[^\S\r\n]*)+(?=\r?\n|$)/u.exec(text.slice(end))?.[0]
  if (!suffix) return text
  if (blocks && [...suffix.matchAll(/\[[^\[\]\r\n]+\]/gu)].some(match => !blocks.some(block =>
    block.kind === 'reference' && block.from === end + match.index && block.to === end + match.index + match[0].length))) return text

  return text.slice(0, end - 2) + suffix + frame[0].slice(-2) + text.slice(end + suffix.length)
}

export function parseFirstFrameText(text: string, firstFrameMode = false, blocks?: ShotInlineBlock[]) {
  if (firstFrameMode) text = attachFirstFrameLineReferences(text, blocks)
  const matches = Array.from(text.matchAll(ANNOTATION_PATTERN))
  const ranges = matches.map((match) => ({ start: match.index, end: match.index + match[0].length }))
  const range = ranges[0]?.start === text.search(/\S/u) ? ranges[0] : null
  return {
    content: range ? (matches[0][1] ?? matches[0][2]).trim() || '@' : '@',
    detailText: text.replace(ANNOTATION_PATTERN, ''),
    timingText: text.replace(ANNOTATION_PATTERN, (match) => match.replace(/[^\r\n]/g, ' ')),
    range,
    ranges,
  }
}
