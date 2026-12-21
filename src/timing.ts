import { parseShotComments } from './firstFrame'
import { englishTiming } from './englishTiming'
import { DIALOGUE_SPEECH_RATES } from './types'
import type {
  CharacterAsset,
  DialogueSpeechRate,
  DialogueTimingSegment,
  ShotTimingSegment,
  ShotInlineBlock,
} from './types'

const dialogueToneGroup = String.raw`(?:（(?:[^（）\r\n]|（[^（）\r\n]*）)*）|\((?:[^()\r\n]|\([^()\r\n]*\))*\))`
const leadingDialogueTone = new RegExp(`^\\s*${dialogueToneGroup}\\s*`, 'u')
const trailingDialogueDirections = new RegExp(`(?:${dialogueToneGroup}\\s*)+$`, 'u')
const voiceCueSuffix = new RegExp(`(?<marker>手机VO|OS|VO)(?<notes>(?:\\s*${dialogueToneGroup})*)\\s*[：:]\\s*$`, 'iu')

export interface DialogueVoiceCue {
  marker: 'OS' | 'VO' | '手机VO'
  speaker: string
  from: number
  to: number
}

export function resolveDialogueVoice(voices: CharacterAsset[], cue: DialogueVoiceCue | undefined, selected?: string) {
  const manual = selected && voices.find(voice => voice.id === selected && !voice.isEnsemble)
  if (manual) return manual
  if (cue?.marker === 'VO' && cue.speaker === '旁白') {
    return voices.find(voice => voice.isMain && voice.isNarrator)
  }
}

export interface ResolvedTimingSegment extends Omit<ParsedTimingSegment, 'speechRate'> {
  id: string
  config: ShotTimingSegment
  legacyTone?: string
  dialogueNotes?: string
}

export interface TimingAnalysis {
  totalCharacters: number
  dialogueCharacters: number
  dialogueArticulationSeconds: number
  punctuationSeconds: number
  actionSeconds: number
  totalSeconds: number
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function trimRange(text: string, start: number, end: number) {
  while (start < end && /\s/u.test(text[start])) start += 1
  while (end > start && /\s/u.test(text[end - 1])) end -= 1
  return { start, end }
}

function normalizeCharacterNames(characterNames: string[]) {
  return Array.from(new Set(characterNames
    .map((name) => name.replace(/[（(][^（）()]*[）)]/gu, '').trim())
    .filter(Boolean)))
    .sort((a, b) => b.length - a.length)
}

interface ParsedTimingSegment {
  kind: ShotTimingSegment['kind']
  sourceText: string
  dialoguePrefix?: string
  dialogueCueEnd?: { from: number; to: number }
  sourceTone?: { text: string; from: number; end: number; to: number }
  voiceCue?: DialogueVoiceCue
  start: number
  end: number
  speechRate?: DialogueSpeechRate
}

function readSourceTone(source: string, start: number): ParsedTimingSegment['sourceTone'] {
  const match = leadingDialogueTone.exec(source)
  if (!match) return
  const group = match[0].trimStart()
  const enclosed = group.trimEnd()
  const from = start + match[0].length - group.length
  return {
    text: enclosed.slice(1, -1).trim(),
    from,
    end: from + enclosed.length,
    to: start + match[0].length,
  }
}

function dialoguePrefixStart(line: string, speakerStart: number) {
  const before = line.slice(0, speakerStart).trimEnd()
  return /[）)]$/u.test(before) ? trailingDialogueDirections.exec(before)?.index ?? speakerStart : speakerStart
}

function readDialogueCueEnd(prefix: RegExpMatchArray, start: number) {
  const { cue, notes, separator, tone } = prefix.groups!
  const to = start + (cue?.length ?? prefix[0].length - (tone?.length ?? 0)) - separator.length
  return { from: to - notes.length, to }
}

export function dialogueCueNotes(text: string, cueEnd?: ParsedTimingSegment['dialogueCueEnd']) {
  return cueEnd ? Array.from(text.slice(cueEnd.from, cueEnd.to).matchAll(new RegExp(dialogueToneGroup, 'gu')),
    ([group]) => group.slice(1, -1).trim()).filter(Boolean).join('，') : ''
}

function readVoiceCue(cue: string, start: number, names: string[]): DialogueVoiceCue | undefined {
  const match = voiceCueSuffix.exec(cue)
  if (!match) return
  const { marker, notes } = match.groups!
  if (match.index && names.includes(cue.slice(0, match.index + marker.length).trim())) return
  const from = start + match.index
  return {
    marker: marker.toUpperCase() as DialogueVoiceCue['marker'],
    speaker: cue.slice(0, match.index).trim(),
    from,
    to: from + marker.length + notes.length,
  }
}

const documentCue = new RegExp(String.raw`(?<cue>(?<notes>(?:\s*${dialogueToneGroup})*)(?<separator>\s*[：:]))(?<tone>\s*${dialogueToneGroup})?\s*$`, 'u')

export function describeDialogue(text: string, prefixStart: number, start: number, config: DialogueTimingSegment, description?: string) {
  const prefix = text.slice(prefixStart, start)
  const match = documentCue.exec(prefix)
  const sourceTone = match?.groups?.tone ? readSourceTone(match.groups.tone, prefixStart + match.index + match.groups.cue.length)
    : match ? readSourceTone(config.sourceText, start) : undefined
  const cue = match ? readDialogueCueEnd(match, prefixStart + match.index) : { from: start, to: start }
  const legacyTone = (config.toneText ?? sourceTone?.text ?? '') + (config.tonePresets?.join('、') ?? '')
  const voiceStart = prefixStart + (leadingDialogueTone.exec(prefix)?.[0].length ?? 0)
  return {
    dialoguePrefix: prefix, dialogueCueEnd: cue, sourceTone, legacyTone,
    dialogueNotes: [description ?? dialogueCueNotes(text, cue), legacyTone].filter(Boolean).join('，'),
    voiceCue: readVoiceCue(text.slice(voiceStart, sourceTone?.from ?? start), voiceStart, []),
  }
}

function parseTimingSegments(text: string, characterNames: string[], blocks: ShotInlineBlock[]): ParsedTimingSegment[] {
  const annotations = parseShotComments(text)
  text = annotations.timingText
  const names = normalizeCharacterNames(characterNames)
  const voiceMarker = '(?:[oO][sS]|(?:手机|旁白)?[vV][oO])'
  const cueEnding = `(?<notes>(?:\\s*${dialogueToneGroup})*)(?<separator>\\s*[：:])`
  const speakerPattern = names.length
    ? `(${names.map(escapeRegExp).join('|')})\\s*(?:${voiceMarker}\\s*)?|${voiceMarker}\\s*`
    : `${voiceMarker}\\s*`
  const prefixPattern = new RegExp(`(?<cue>(?:${speakerPattern})${cueEnding})(?:\\s*${dialogueToneGroup})?`, 'gu')
  // An explicitly marked dialogue may have a speaker that is not in the asset list.
  const manualSpeaker = String.raw`(?<![\p{L}\p{N}_])[\p{L}\p{N}_·]+\s*(?:${voiceMarker})?`
  const inlinePrefixPattern = new RegExp(`(?:${speakerPattern}|${manualSpeaker})${cueEnding}(?<tone>\\s*${dialogueToneGroup})?$`, 'u')
  const references = blocks.filter(block => block.kind === 'reference')
  const actions = blocks.filter(block => block.kind === 'action')
  const dialogues = blocks.filter(block => block.kind === 'dialogue')
  const presets = blocks.filter(block => block.kind === 'preset-timing')
  const voiceOnlyPattern = presets.length && names.length
    ? new RegExp(`(?<cue>${voiceMarker}\\s*${cueEnding})(?:\\s*${dialogueToneGroup})?`, 'gu') : prefixPattern
  const presetPrefixPattern = presets.length && names.length
    ? new RegExp(`(?:${voiceMarker}\\s*|${manualSpeaker})${cueEnding}(?<tone>\\s*${dialogueToneGroup})?$`, 'u') : inlinePrefixPattern
  const result: ParsedTimingSegment[] = []
  const boundaries = [...new Set(actions.flatMap(action => [action.from, action.to]))]
  let boundary = 0
  const addAction = (start: number, end: number) => {
    while (start < end) {
      while (boundaries[boundary] <= start) boundary++
      const stop = Math.min(boundaries[boundary] ?? end, end)
      const range = trimRange(text, start, stop)
      if (range.start < range.end) result.push({ kind: 'action', sourceText: text.slice(range.start, range.end), ...range })
      start = stop
    }
  }
  let lineStart = 0
  let dialogueIndex = 0
  let presetIndex = 0
  for (const line of text.split('\n')) {
    const lineEnd = lineStart + line.length
    while (presets[presetIndex]?.to <= lineStart) presetIndex += 1
    const inPreset = presets[presetIndex]?.from < lineEnd
    const pattern = inPreset ? voiceOnlyPattern : prefixPattern
    const cues = [...line.matchAll(pattern)].map(cue => ({
      speakerStart: lineStart + cue.index,
      prefixStart: lineStart + dialoguePrefixStart(line, cue.index),
      bodyStart: lineStart + cue.index + cue.groups!.cue.length,
    })).filter(cue => !references.some(ref => ref.from < cue.speakerStart && cue.speakerStart < ref.to)
      && !actions.some(action => action.from <= cue.speakerStart && cue.speakerStart < action.to))
    const lineDialogues: { from: number; to: number; speechRate?: DialogueSpeechRate }[] = []
    while (dialogues[dialogueIndex]?.from < lineEnd) {
      const dialogue = dialogues[dialogueIndex++]
      const nextPrefix = cues.find(cue => dialogue.from < cue.prefixStart && cue.prefixStart < dialogue.to && dialogue.to <= cue.speakerStart)
      const to = nextPrefix ? trimRange(text, dialogue.from, nextPrefix.prefixStart).end : dialogue.to
      if (dialogue.from >= lineStart && to <= lineEnd && text.slice(dialogue.from, to).trim()) lineDialogues.push({ ...dialogue, to })
    }

    for (const [index, cue] of cues.entries()) {
      const nextAction = actions.find(action => action.from >= cue.bodyStart)
      const range = trimRange(text, cue.bodyStart, Math.min(nextAction?.from ?? lineEnd, cues[index + 1]?.prefixStart ?? lineEnd))
      if (range.start < range.end && !lineDialogues.some(block => range.start < block.to && block.from < range.end)) {
        lineDialogues.push({ from: range.start, to: range.end })
      }
    }

    let cursor = lineStart
    for (const { from, to, speechRate } of lineDialogues.sort((a, b) => a.from - b.from)) {
      const prefixStart = actions.reduce((start, action) => action.to <= from ? Math.max(start, action.to) : start, cursor)
      const before = text.slice(prefixStart, from).trimEnd()
      const prefix = (inPreset ? presetPrefixPattern : inlinePrefixPattern).exec(before)
      const actionEnd = prefix ? prefixStart + dialoguePrefixStart(before, prefix.index) : from
      const tone = prefix?.groups?.tone
      const toneStart = tone ? prefixStart + before.length - tone.length : from
      const unnamedNote = prefix ? undefined : readSourceTone(text.slice(from, to), from)
      addAction(cursor, actionEnd)
      result.push({
        kind: 'dialogue', sourceText: text.slice(from, to), start: from, end: to, speechRate,
        dialoguePrefix: prefix ? text.slice(actionEnd, toneStart) : undefined,
        dialogueCueEnd: prefix ? readDialogueCueEnd(prefix, prefixStart + prefix.index)
          : unnamedNote ? { from: unnamedNote.from, to: unnamedNote.end } : { from, to: from },
        voiceCue: prefix ? readVoiceCue(text.slice(prefixStart + prefix.index, toneStart), prefixStart + prefix.index, inPreset ? [] : names) : undefined,
        sourceTone: tone ? readSourceTone(text.slice(toneStart, from), toneStart) : undefined,
      })
      cursor = to
    }
    addAction(cursor, lineEnd)
    lineStart = lineEnd + 1
  }
  return result
}

export function resolveTimingSegments(text: string, characterNames: string[], blocks: ShotInlineBlock[] = []): ResolvedTimingSegment[] {
  return parseTimingSegments(text, characterNames, blocks).map(segment => {
    const id = segment.kind + '-' + segment.start
    const { sourceText } = segment
    const config: ShotTimingSegment = segment.kind === 'dialogue'
      ? { id, kind: 'dialogue', sourceText, speechRate: segment.speechRate ?? 'medium' }
      : { id, kind: 'action', sourceText, shotCount: 1, secondsPerShot: 2 }
    const sourceTone = segment.sourceTone ?? (segment.dialoguePrefix ? readSourceTone(segment.sourceText, segment.start) : undefined)
    const legacyTone = sourceTone?.text
    const dialogueNotes = config.kind === 'dialogue'
      ? [dialogueCueNotes(text, segment.dialogueCueEnd), legacyTone].filter(Boolean).join('，')
      : undefined
    return { ...segment, sourceTone, id: config.id, config, legacyTone, dialogueNotes }
  })
}

export function countNonPunctuationCharacters(text: string) {
  return Array.from(text.replace(/[\p{P}\p{S}\s]/gu, '')).length
}

export function spokenText(text: string) {
  let parenthesisDepth = 0
  let result = ''
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '（' || character === '(') {
      parenthesisDepth += 1
      continue
    }
    if (character === '）' || character === ')') {
      parenthesisDepth = Math.max(0, parenthesisDepth - 1)
      continue
    }
    if (parenthesisDepth === 0) {
      result += character
    }
  }
  return result
}

function punctuationPauseSeconds(text: string) {
  const clusters = text.match(/[\p{P}\p{S}]+/gu) ?? []
  return clusters.reduce((total, cluster) => {
    let pause = 0
    if (/[、]/u.test(cluster)) pause = Math.max(pause, 0.15)
    if (/[，,；;：:]/u.test(cluster)) pause = Math.max(pause, 0.3)
    if (/[。.!！?？]/u.test(cluster)) pause = Math.max(pause, 0.6)
    if (/…|—|\.{3,}/u.test(cluster)) pause = Math.max(pause, 0.8)
    return total + pause
  }, 0)
}

export function analyzeDialogueTiming(text: string, speechRate: DialogueSpeechRate) {
  const spoken = spokenText(text)
  const articulationSeconds = countNonPunctuationCharacters(spoken) / DIALOGUE_SPEECH_RATES[speechRate]
  const pauseSeconds = punctuationPauseSeconds(spoken)
  return {
    articulationSeconds,
    pauseSeconds,
    totalSeconds: articulationSeconds + pauseSeconds,
  }
}

export function analyzeScriptTiming(text: string, characterNames: string[], english?: Iterator<string>): TimingAnalysis {
  const analysis: TimingAnalysis = {
    totalCharacters: countNonPunctuationCharacters(parseShotComments(text).timingText),
    dialogueCharacters: 0,
    dialogueArticulationSeconds: 0,
    punctuationSeconds: 0,
    actionSeconds: 0,
    totalSeconds: 0,
  }
  for (const { sourceText, config } of resolveTimingSegments(text, characterNames)) {
    if (config.kind === 'action') {
      analysis.actionSeconds += config.secondsPerShot * config.shotCount
    } else {
      const translation = english?.next().value
      if (translation) {
        const { words, tenths, pauseSeconds } = englishTiming(translation, config.speechRate)
        analysis.dialogueCharacters += words
        analysis.dialogueArticulationSeconds += tenths / 10 - pauseSeconds
        analysis.punctuationSeconds += pauseSeconds
        continue
      }
      const spoken = spokenText(sourceText)
      const count = countNonPunctuationCharacters(spoken)
      analysis.dialogueCharacters += count
      analysis.dialogueArticulationSeconds += count / DIALOGUE_SPEECH_RATES[config.speechRate]
      analysis.punctuationSeconds += punctuationPauseSeconds(spoken)
    }
  }
  analysis.totalSeconds = analysis.dialogueArticulationSeconds
    + analysis.punctuationSeconds
    + analysis.actionSeconds
  if (english) analysis.totalSeconds = Math.round(analysis.totalSeconds * 10) / 10
  return analysis
}
