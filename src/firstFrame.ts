import type { ShotTimeBlock } from './types'

export const FIRST_FRAME_SECONDS = 0.5
const ANNOTATION_PATTERN = /\/\*([\s\S]*?)\*\//gu

export function hasFirstFrame(blocks?: ShotTimeBlock[]) {
  return blocks?.[0]?.firstFrame === true
}

export function migrateBracketComments(text: string) {
  return text.replace(/\/\*[\s\S]*?\*\/|【【([\s\S]*?)】】/gu, (match, content: string | undefined) =>
    content === undefined ? match : `/*${content}*/`)
}

export function parseShotComments(text: string) {
  const ranges = Array.from(text.matchAll(ANNOTATION_PATTERN), match => ({ start: match.index, end: match.index + match[0].length }))
  return {
    detailText: text.replace(ANNOTATION_PATTERN, ''),
    timingText: text.replace(ANNOTATION_PATTERN, match => match.replace(/[^\r\n]/g, ' ')),
    ranges,
  }
}

export function firstFrameBodyStart(timingText: string, overrides: ShotTimeBlock[] = []) {
  const firstEnd = timingText.indexOf('\n')
  if (firstEnd < 0) return timingText.length
  if (!timingText.slice(0, firstEnd).trim()) return firstEnd + 1

  const byLine = new Map(overrides.map(block => [block.lineStart, block]))
  for (let start = firstEnd + 1; start <= timingText.length;) {
    const nextBreak = timingText.indexOf('\n', start)
    const end = nextBreak < 0 ? timingText.length : nextBreak
    const block = byLine.get(start)
    if (block && !block.hidden && (block.keepOnEmpty || timingText.slice(start, end).trim())) return start
    start = end + 1
  }
  return timingText.length
}
