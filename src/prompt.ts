import { renderSpeech } from './precisionTiming'
import { projectDocument } from './shotDocument'
import { resolveDialogueVoice } from './timing'
import { characterAppearance } from './sharedCharacters'
import { createCharacterConfig } from './defaults'
import { activePromptProfile } from './config'
import { parseShotComments } from './firstFrame'
import { protectLiteralShotReferences, restoreLiteralShotReferences } from './shotBlocks'
import { annotateShotTiming, integerOutputTiming, outputShotTiming, shotTimingLabel, type ShotTiming } from './precisionTiming'
import type {
  CharacterConfig,
  CharacterAsset,
  DetectedCharacter,
  GlobalConfig,
  ReferenceMode,
  SceneAsset,
  Shot,
  UnitCharacter,
} from './types'

type CharacterMatchCandidate = {
  name: string
  matchName: string
}

const PHONE_VOICE_PATTERN = /手机vo(?:（([^（）()\r\n]*)）|\(([^（）()\r\n]*)\)|(?![（(]))/giu
const VOICE_RENDER_PATTERN = /(?<![a-z\d_])(手机VO|OS|VO)(?:（([^（）()\r\n]*)）|\(([^（）()\r\n]*)\)|(?![（(])(?=$|[\s\p{P}\p{S}]))/giu
const VOICE_NOTE = /^(?:音色参考\s*(\[[^\[\]]+\]|@)|使用\s*(\[[^\[\]]+\]|@)\s*的音色)$/u

export function findPhoneVoiceMatches(text: string) {
  return Array.from(text.matchAll(PHONE_VOICE_PATTERN))
}

export function formatPhoneVoiceText(text: string) {
  return formatVoiceMarkers(text, true)
}

export function formatShotDetailText(text: string, characterNames: string[] = []) {
  return formatVoiceMarkers(text, false, characterNames)
}

function formatVoiceMarkers(text: string, phoneOnly = false, characterNames: string[] = []) {
  const candidates = buildCharacterMatchCandidates(characterNames).sort((a, b) => b.matchName.length - a.matchName.length)
  return text.replace(VOICE_RENDER_PATTERN, (match, marker: string, chineseContent: string | undefined, englishContent: string | undefined, offset: number) => {
    const normalizedMarker = marker.toUpperCase()
    if (phoneOnly && normalizedMarker !== '手机VO') return match
    const prefix = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset).trimEnd()
    const speaker = candidates.find((candidate) => prefix.endsWith(candidate.matchName))
    const label = normalizedMarker === '手机VO' ? '手机传来的VO' : normalizedMarker
    return `${label}（${voiceInstructions(normalizedMarker, speaker?.name, chineseContent ?? englishContent ?? '')}）`
  })
}

function voiceInstructions(marker: string, name: string | undefined, note: string) {
  let reference = name ? `[${name}.mp3]` : '@'
  const tones = note.split('，').map(part => part.trim()).filter(part => {
    const voice = VOICE_NOTE.exec(part)
    if (voice && !name) {
      const source = voice[1] ?? voice[2]
      reference = source === '@' ? source : `[${formatPromptReferenceName(source.slice(1, -1).trim(), true)}]`
    }
    return part && part !== '嘴巴紧闭' && !voice
  })
  return [...new Set([`使用${reference}的音色`, marker === 'OS' ? '嘴巴紧闭' : '', ...tones].filter(Boolean))].join('，')
}

export function countNonPunctuationCharacters(text: string) {
  return Array.from(text.replace(/[\p{P}\p{S}\s]/gu, '')).length
}

export function recommendedSeconds(text: string) {
  return countNonPunctuationCharacters(text) / 6
}

export function formatSeconds(seconds: number) {
  return `${seconds.toFixed(1).replace(/\.0$/, '')} 秒`
}

export function normalizeCharacterNameForMatch(name: string) {
  return name.replace(/[（(][^（）()]*[）)]/g, '').trim()
}

export function detectCharacters(text: string, names: string[]): DetectedCharacter[] {
  const candidates = buildCharacterMatchCandidates(names)
  const searchableText = removeDialogueContent(text, candidates.map((candidate) => candidate.matchName))

  return candidates
    .filter((candidate) => text.includes(candidate.matchName))
    .filter((candidate) => searchableText.includes(candidate.matchName))
    .map((candidate) => ({
      name: candidate.name,
      includeVoice: hasDialoguePattern(text, candidate.matchName),
    }))
}

function buildCharacterMatchCandidates(names: string[]): CharacterMatchCandidate[] {
  const seen = new Set<string>()

  return names
    .map((name) => {
      const trimmed = name.trim()
      return {
        name: trimmed,
        matchName: normalizeCharacterNameForMatch(trimmed),
      }
    })
    .filter((candidate) => {
      if (!candidate.name || !candidate.matchName || seen.has(candidate.matchName)) {
        return false
      }

      seen.add(candidate.matchName)
      return true
    })
}

export function buildDetectedCharacters(detected: DetectedCharacter[]): CharacterConfig[] {
  return detected.map((character) => createCharacterConfig(character.name, character.includeVoice))
}

export function mergeDetectedCharacters(
  current: CharacterConfig[],
  detected: DetectedCharacter[],
  updateVoiceSuggestions: boolean,
) {
  const next = current.map((character) => ({ ...character }))

  detected.forEach((character) => {
    const existing = next.find((item) => item.name === character.name)

    if (!existing) {
      next.push(createCharacterConfig(character.name, character.includeVoice))
      return
    }

    if (updateVoiceSuggestions && character.includeVoice && !existing.includeVoice) {
      existing.includeVoice = true
    }
  })

  return next
}

export function composeShotDetail(
  globalConfig: GlobalConfig,
  shot: Shot,
  promptProfileId?: string,
  _estimatedSeconds?: number,
  characterAssets: CharacterAsset[] = [],
  referenceName?: string,
  referenceMode: ReferenceMode = globalConfig.prompt.referenceMode,
  timing?: ShotTiming,
  preserveLiterals = false,
) {
  const profile = activePromptProfile(globalConfig, promptProfileId)
  const names = referenceMode === 'basic'
    ? []
    : [...shot.characters.map((character) => character.name), ...characterAssets.map((character) => character.name)]
  const formatDetail = (source: string) => formatShotDetailText(source.replace(/[\[\uE002]([^\[\]\uE002\r\n]+)\]/g, (match, content: string, offset: number) => {
    const name = content.trim()
    if (!name) return match
    const reference = prepareManualReferenceName(name, source.slice(0, offset))
    if (match.startsWith('\uE002')) return `[${reference}]`
    const stem = name.replace(/\.[a-z\d]+$/i, '').replace(/\.+$/u, '')
    const separator = stem.lastIndexOf('的')
    const shortName = separator > 0 && stem.slice(0, separator).trim() ? stem.slice(separator + 1).trim() : ''
    return `${shortName || name}[${reference}]`
  }), names)
  const view = projectDocument(shot.content)
  const protectedText = protectLiteralShotReferences(view.text, view.inlineBlocks, true)
  const precise = shot.showOutputSeconds !== false
  const { rows, bodyStart, firstFrame: frameTiming } = integerOutputTiming(timing ?? outputShotTiming(shot, view))
  const { ranges } = parseShotComments(protectedText)
  const crossingComment = ranges.find(range => range.start < bodyStart && bodyStart < range.end)
  const voiceCandidates = buildCharacterMatchCandidates(names)
  const { text, labels } = annotateShotTiming(protectedText, rows, precise, (cue, selected, notes) => {
    const asset = resolveDialogueVoice(characterAssets, cue, selected)
    const speaker = voiceCandidates.find(candidate => candidate.matchName === cue.speaker)
    return voiceInstructions(cue.marker, (asset || speaker)?.name, notes)
  }, crossingComment?.end ?? bodyStart)
  const parsed = parseShotComments(formatDetail(text))
  const detailText = parsed.detailText.replace(/\n(?:[^\S\n]*\n)+/gu, '\n')
  const body = joinPromptBlocks([profile.shotPrefix, detailText])
  let firstFrame = ''
  if (frameTiming) {
    let source = protectedText.slice(0, crossingComment?.start ?? bodyStart)
    for (const { start, end, config } of timing?.frameDialogues.slice().reverse() ?? []) {
      if (config.kind === 'dialogue' && config.englishText)
        source = source.slice(0, start) + renderSpeech(source.slice(start, end), config.englishText, labels) + source.slice(end)
    }
    const frame = parseShotComments(source).detailText.trim()
    const frameContent = frame ? formatPromptReferences(formatDetail(frame)) : `[${firstFrameSceneReference(shot, referenceName) ?? '场景.png'}] `
    firstFrame = `${shotTimingLabel({ ...frameTiming, camera: { scale: '远景' } }, precise)}\n${frameContent}`
  }
  const detail = [firstFrame, formatPromptReferences(body)].filter(Boolean).join('\n\n')
  return (preserveLiterals ? detail : restoreLiteralShotReferences(detail))
    .replace(/\uE003(\d+)\uE004/g, (placeholder, index) => labels[Number(index)] ?? placeholder)
}

export function composePrompt(
  globalConfig: GlobalConfig,
  shot: Shot,
  promptProfileId?: string,
  estimatedSeconds?: number,
  characterAssets: CharacterAsset[] = [],
  referenceName?: string,
  referenceMode: ReferenceMode = globalConfig.prompt.referenceMode,
  appearanceReferencePrefix = '',
  episodeId = '',
  unitCharacters: UnitCharacter[] = [],
  timing?: ShotTiming,
  preserveLiterals = false,
) {
  const profile = activePromptProfile(globalConfig, promptProfileId)
  const characterCount = shot.characters.filter((character) => character.name.trim()).length
  const sections = [
    ['一、基础设定', joinPromptBlocks([
      profile.basePrefix,
      characterCount > 2 ? profile.baseSuffix : '',
    ])],
    ['二、场景与角色设定', joinPromptBlocks([
      profile.sceneRolePrefix,
      composeSceneRoleSection(shot, characterAssets, referenceName, referenceMode, appearanceReferencePrefix, episodeId, unitCharacters),
      profile.sceneRoleSuffix,
    ])],
  ]

  return [
    ...sections.map(([title, content]) => `${title}\n${formatPromptReferences(content)}`),
    `三、分镜详情\n${composeShotDetail(globalConfig, shot, promptProfileId, estimatedSeconds, characterAssets, referenceName, referenceMode, timing, preserveLiterals)}`,
  ].join('\n\n')
}

function composeSceneRoleSection(shot: Shot, characterAssets: CharacterAsset[], referenceName: string | undefined, referenceMode: ReferenceMode, appearanceReferencePrefix: string, episodeId: string, unitCharacters: UnitCharacter[]) {
  return joinPromptBlocks([
    composeSceneSettings(shot, referenceMode === 'basic' ? undefined : referenceName, referenceMode),
    composeCharacterSettings(shot, characterAssets, referenceMode !== 'basic', referenceMode === 'detailed' ? appearanceReferencePrefix : '', episodeId, unitCharacters),
  ])
}

export function sceneReferenceName(scene: Pick<SceneAsset, 'name' | 'time'>) {
  return `${scene.time}·${scene.name.trim()}`
}

export function firstFrameSceneReference(shot: Pick<Shot, 'scenes' | 'usePositionReference'>, referenceName?: string) {
  if (shot.usePositionReference) return referenceName ? formatPromptReferenceName(referenceName) : undefined
  const scene = shot.scenes.find(item => item.name.trim())
  return scene ? formatPromptReferenceName(sceneReferenceName(scene)) : undefined
}

export function composeSceneSettings(shot: Shot, referenceName?: string, referenceMode: ReferenceMode = 'detailed') {
  const lines: string[] = []

  shot.scenes
    .filter((scene) => scene.name.trim())
    .forEach((scene) => {
      const parts: string[] = [scene.time]

      if (scene.space !== '无') {
        parts.push(scene.space)
      }

      parts.push(scene.name.trim())

      if (scene.statusText?.trim()) {
        parts.push(scene.statusText.trim())
      }

      const sceneReference = shot.usePositionReference ? '' : referenceMode === 'basic' ? '@' : ` [${sceneReferenceName(scene)}] `
      lines.push(`分镜场景设定在${parts.join('，')}${sceneReference}。`)
    })

  if (shot.usePositionReference) {
    lines.push(`多角色位置参考${referenceName ? ` [${referenceName}] ` : '@'}（仅参考图中角色在空间中的位置，角色动作、姿态、情绪均以分镜详情为准）。`)
  }

  return lines.join('\n')
}

export function composeCharacterSettings(shot: Shot, characterAssets: CharacterAsset[] = [], resolveReferences = false, _appearanceReferencePrefix = '', episodeId = '', unitCharacters: UnitCharacter[] = []) {
  const lines: string[] = []

  shot.characters
    .filter((character) => character.name.trim())
    .forEach((character) => {
      const name = character.name.trim()
      const asset = characterAssets.find((asset) => asset.id === character.characterId) ?? characterAssets.find((asset) => asset.name === character.name.trim())
      const appearance = asset ? characterAppearance(asset, episodeId, shot, unitCharacters) : null
      const parts = asset?.isEnsemble ? [name] : character.voiceOnly ? [] : [`${name}的妆造是${resolveReferences ? ` [${appearance?.referenceName ?? name}] ` : '@'}`]
      const appearanceDescription = appearance?.description.trim()

      if (appearanceDescription) {
        parts.push(appearanceDescription)
      }

      if (character.includeVoice && !asset?.isEnsemble) {
        parts.push(`${character.voiceOnly ? `${name}的` : ''}音色是${resolveReferences ? ` [${name}.] ` : '@'}`)
        if (asset?.voiceDescriptionEnabled && asset.voiceDescription.trim()) {
          parts.push(asset.voiceDescription.trim())
        }
      }

      if (character.statusText?.trim()) {
        parts.push(character.statusText.trim())
      }

      if (parts.length) lines.push(`${parts.join('，')}。`)
    })

  return lines.join('\n')
}

function joinPromptBlocks(blocks: string[]) {
  return blocks.map((block) => block.trim()).filter(Boolean).join('\n')
}

export function prepareManualReferenceName(name: string, precedingText: string) {
  const voiceContext = /(?:音色是|音色参考)[ \t]*$/u.test(precedingText)
  return voiceContext && !/\.[a-z\d]+$/i.test(name) && !name.endsWith('.') ? `${name}.` : name
}

export function formatPromptReferenceName(name: string, voiceContext = false) {
  const extension = name.match(/\.[a-z\d]+$/i)?.[0]
  const isVoice = name.endsWith('.') || extension?.toLowerCase() === '.mp3' || voiceContext
  const stem = extension ? name.slice(0, -extension.length) : name.replace(/\.+$/u, '')
  return extension ? name : `${stem}${isVoice ? '.mp3' : '.png'}`
}

export function formatPromptReferences(text: string) {
  const references = text.replace(/\[([^\[\]\r\n]*)\]/g, (match, content: string, offset: number) => {
    const name = content.trim()
    if (!name) return match
    const renderedName = formatPromptReferenceName(name, /(?:音色是|音色参考)[ \t]*$/u.test(text.slice(0, offset)))
    return `[${renderedName}]`
  })
  return references.replace(/(?<![ \t])(?=\[[^\[\]\r\n]*\])/g, ' ')
    .replace(/(\[[^\[\]\r\n]*\])(?![ \t])/g, '$1 ')
}

function removeDialogueContent(text: string, names: string[]) {
  if (!names.length) {
    return text
  }

  return text
    .split(/\r?\n/)
    .map((line) => {
      const speaker = names.find((name) => hasDialoguePrefix(line, name))
      return speaker ? speaker : line
    })
    .join('\n')
}

function hasDialoguePattern(text: string, name: string) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const dialoguePattern = new RegExp(`${escapedName}(?:[（(][^）)]*[）)])?[:：]`)
  return dialoguePattern.test(text)
}

function hasDialoguePrefix(line: string, name: string) {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const dialoguePattern = new RegExp(`^\\s*${escapedName}(?:[（(][^）)]*[）)])?[:：]`)
  return dialoguePattern.test(line)
}
