import { ChangeSet, Text } from '@codemirror/state'
import type { ShotDetail, ShotTimeBlock } from './types'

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

type LegacyFirstFrame = Pick<ShotDetail, 'text' | 'inlineBlocks' | 'precisionTiming'> & {
  firstFrameMode?: boolean
  firstFrameLayout?: 'line'
}

export function migrateLegacyFirstFrame(shot: LegacyFirstFrame) {
  const enabled = shot.firstFrameMode === true
  const oldLayout = shot.firstFrameLayout !== 'line'
  delete shot.firstFrameMode
  delete shot.firstFrameLayout
  if (!enabled || hasFirstFrame(shot.precisionTiming)) return
  const changes = oldLayout && shot.text.trim() ? migrateLegacyFirstFrameLayout(shot) : undefined
  const blocks = shot.precisionTiming ?? []
  const original = blocks.find(block => block.lineStart === 0)
  shot.precisionTiming = [{ ...original, lineStart: 0, hidden: undefined, firstFrame: true }, ...blocks.filter(block => block.lineStart !== 0)]
  return changes
}

function migrateLegacyFirstFrameLayout(shot: LegacyFirstFrame) {
  const { text } = shot
  const { timingText } = parseShotComments(text)
  const first = text.matchAll(ANNOTATION_PATTERN).next().value
  const frame = first?.index === text.search(/\S/u) ? first : undefined
  const frameContent = frame ? frame[1] : ''
  const frameEnd = frame ? frame.index + frame[0].length : 0
  const tail = text.slice(frameEnd).split('\n', 1)[0]
  const legacySuffix = frame && /^[^\S\r\n]*(?:(?:\[[^\[\]\r\n]+\]|[@＠])[^\S\r\n]*)+$/u.test(tail)
    && [...tail.matchAll(/\[[^\[\]\r\n]+\]/gu)].every(match => !shot.inlineBlocks || shot.inlineBlocks.some(block =>
      block.kind === 'reference' && block.from === frameEnd + match.index && block.to === frameEnd + match.index + match[0].length))
  const source = Text.of(text.split('\n'))
  const changes = frame && (frameContent.trim() || legacySuffix)
    ? ChangeSet.of([
      { from: 0, to: frame.index + 2 + frameContent.length - frameContent.trimStart().length },
      { from: frameEnd - 2, to: frameEnd, insert: !legacySuffix && tail.trim() ? '\n' : '' },
    ], text.length)
    : ChangeSet.of(timingText.split('\n', 1)[0].trim() ? { from: 0, insert: '\n' } : [], text.length)
  if (changes.empty) return

  const target = changes.apply(source)
  if (shot.inlineBlocks) shot.inlineBlocks = shot.inlineBlocks.flatMap(block => {
    const from = changes.mapPos(block.from, 1)
    const to = changes.mapPos(block.to, -1)
    return from < to ? [{ ...block, from, to }] : []
  })
  const overrides = new Map<number, ShotTimeBlock>()
  for (const block of shot.precisionTiming ?? []) {
    const line = source.lineAt(block.lineStart)
    const bodyOffset = timingText.slice(line.from, line.to).search(/\S/u)
    const position = changes.mapPos(line.from + Math.max(0, bodyOffset), 1)
    const lineStart = target.lineAt(position).from
    overrides.set(lineStart, { ...block, lineStart })
  }
  if (frame && (frameContent.trim() || legacySuffix)) {
    const lastFramePosition = legacySuffix ? frameEnd + tail.length : frameEnd - 2
    const frameLastLine = target.lineAt(changes.mapPos(lastFramePosition, -1)).number
    for (let line = 2; line <= frameLastLine; line += 1) {
      const { from, text } = target.line(line)
      if (text.trim()) overrides.set(from, { ...overrides.get(from), lineStart: from, hidden: true })
    }
  }
  shot.text = target.toString()
  shot.precisionTiming = overrides.size ? [...overrides.values()].sort((a, b) => a.lineStart - b.lineStart) : undefined
  return changes
}
