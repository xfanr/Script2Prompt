import { parseFirstFrameText } from './firstFrame'
import { findPhoneVoiceMatches, normalizeCharacterNameForMatch } from './prompt'
import type { ResolvedTimingSegment } from './timing'
import type { CharacterConfig } from './types'
import type { UiEmojiName } from './uiEmoji'
import { shotReferenceRanges } from './shotBlocks'
import type { ShotInlineBlock } from './types'

export type ShotTextCharacter = Pick<CharacterConfig, 'name' | 'includeVoice'>

export interface ShotTextMark {
  from: number
  to: number
  className: string
  timingId?: string
}

export interface ShotTextToken extends ShotTextMark {
  kind: 'dialogue' | 'reference'
  text: string
  label: string
  emoji: UiEmojiName
}

export function shotTextTokens(text: string, timing: ResolvedTimingSegment[], characters: ShotTextCharacter[], blocks?: ShotInlineBlock[]) {
  const marks: ShotTextMark[] = []
  const tokens: ShotTextToken[] = []
  const excluded: { from: number; to: number }[] = []
  const overlaps = (from: number, to: number) => excluded.some(range => from < range.to && to > range.from)

  for (const { start: from, end: to } of parseFirstFrameText(text).ranges) {
    excluded.push({ from, to })
    marks.push({ from, to, className: 'script-note' })
  }

  const parentheses: { expected: string; from: number }[] = []
  for (const match of text.matchAll(/[（）()]/gu)) {
    const from = match.index
    if (overlaps(from, from + 1)) continue
    if (match[0] === '（' || match[0] === '(') {
      parentheses.push({ from, expected: match[0] === '（' ? '）' : ')' })
    } else if (parentheses.at(-1)?.expected === match[0]) {
      const opening = parentheses.pop()!
      marks.push({ from: opening.from, to: from + 1, className: 'script-parentheses' })
    }
  }

  for (const segment of timing) {
    const { start: from, end: to, id: timingId } = segment
    if (segment.kind === 'dialogue') {
      const content = text.slice(from, to)
      tokens.push({ from, to, timingId, kind: 'dialogue', className: 'timing-segment is-dialogue', text: content, label: content, emoji: '💬' })
      excluded.push({ from, to })
    } else {
      marks.push({ from, to, timingId, className: 'timing-segment is-action' })
    }
  }

  for (const { from, to, label } of shotReferenceRanges(text, blocks)) {
    if (overlaps(from, to)) continue
    tokens.push({ from, to, kind: 'reference', className: 'manual-reference', text: text.slice(from, to), label, emoji: '📌' })
    excluded.push({ from, to })
  }

  for (const match of [
    ...findPhoneVoiceMatches(text),
    ...text.matchAll(/(?:os|vo)(?=\s*(?:（[^）\r\n]*）|\([^)\r\n]*\))?\s*[：:])/gi),
  ]) {
    const from = match.index!
    const to = from + match[0].length
    if (overlaps(from, to)) continue
    marks.push({ from, to, className: match[0].startsWith('手机') ? 'phone-voice-marker' : 'voice-marker' })
    excluded.push({ from, to })
  }

  const names = new Map<string, boolean>()
  for (const character of characters) {
    const name = normalizeCharacterNameForMatch(character.name)
    if (name && !names.has(name)) names.set(name, character.includeVoice)
  }
  if (names.size) {
    const pattern = [...names.keys()].sort((a, b) => b.length - a.length)
      .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    for (const match of text.matchAll(new RegExp(pattern, 'g'))) {
      const from = match.index
      const to = from + match[0].length
      if (overlaps(from, to)) continue
      marks.push({
        from, to,
        className: names.get(match[0]) ? 'matched-character with-voice' : 'matched-character without-voice',
      })
    }
  }
  return { marks: marks.filter(mark => mark.from < mark.to), tokens }
}
