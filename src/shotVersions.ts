import { migrateBracketComments, migrateLegacyFirstFrame } from './firstFrame'
import { migrateTimingBlocks, normalizeShotTiming } from './precisionTiming'
import { normalizeShotInlineBlocks } from './shotBlocks'
import { identifyLegacyShotBlocks } from './timing'
import { normalizeDialogueNotes } from './dialogueNotes'
import type { Shot, ShotDetail, ShotDetailVersion } from './types'

export function activeShotVersion(shot: Shot) {
  return shot.detailVersions.find(version => version.detail === null)!
}

export function primaryShotDetail(shot: Shot): ShotDetail {
  return shot.detailVersions[0].detail ?? shot
}

export function shotDetails(shot: Shot): ShotDetail[] {
  return shot.detailVersions.map(version => version.detail ?? shot)
}

export function shotVersionLetter(index: number) {
  let label = ''
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) {
    label = String.fromCharCode(65 + (number - 1) % 26) + label
  }
  return label
}

export function shotDetailFields(detail: ShotDetail): ShotDetail {
  const {
    text, durationLimitSeconds, timingSegments, inlineBlocks, showOutputSeconds, timingBlocks, precisionTiming,
    scenes, characters, referenceShotNumber, referenceEpisodeId, usePositionReference, useReverseAngle,
  } = detail
  return {
    text, durationLimitSeconds, timingSegments, inlineBlocks, showOutputSeconds, timingBlocks, precisionTiming,
    scenes, characters, referenceShotNumber, referenceEpisodeId, usePositionReference, useReverseAngle,
  }
}

export function selectShotVersion(shot: Shot, version: ShotDetailVersion) {
  if (!version.detail) return
  activeShotVersion(shot).detail = shotDetailFields(shot)
  Object.assign(shot, shotDetailFields(version.detail))
  version.detail = null
}

export function normalizeShotDetails(shot: Shot, timingNames: string[], normalizeMaterials: (detail: ShotDetail) => void, legacyComments = false) {
  const ids = new Set<string>()
  let hasActive = false
  const raw: unknown = shot.detailVersions
  const versions = Array.isArray(raw) ? raw.filter((version): version is ShotDetailVersion => {
    if (!version || typeof version.id !== 'string' || !version.id || ids.has(version.id)) return false
    if (version.detail === null) {
      if (hasActive) return false
      hasActive = true
    } else if (!version.detail || typeof version.detail.text !== 'string') return false
    ids.add(version.id)
    return true
  }) : []
  shot.detailVersions = hasActive ? versions : [{ id: shot.id, detail: null }, ...versions.filter(version => version.id !== shot.id)]

  normalizeMaterials(shot)
  for (const detail of shotDetails(shot)) {
    if (detail !== shot) {
      // Older versions only saved the editor fields. Seed each with its own copy of the shared materials.
      detail.scenes ??= shot.scenes.map(scene => ({ ...scene }))
      detail.characters ??= shot.characters.map(character => ({ ...character }))
      if (detail.referenceShotNumber === undefined) detail.referenceShotNumber = shot.referenceShotNumber
      if (detail.referenceEpisodeId === undefined) detail.referenceEpisodeId = shot.referenceEpisodeId
      detail.usePositionReference ??= shot.usePositionReference
      detail.useReverseAngle = false
      normalizeMaterials(detail)
    }
    const names = [...timingNames, ...detail.characters.map(character => character.name)]
    detail.text = typeof detail.text === 'string' ? detail.text.replace(/\r\n?/g, '\n') : ''
    if (legacyComments) detail.text = migrateBracketComments(detail.text)
    detail.inlineBlocks = detail.inlineBlocks === undefined
      ? identifyLegacyShotBlocks(detail.text, names, detail.timingSegments)
      : normalizeShotInlineBlocks(detail.inlineBlocks, detail.text)
    normalizeShotTiming(detail)
    migrateLegacyFirstFrame(detail)
    migrateTimingBlocks(detail)
    Object.assign(detail, normalizeDialogueNotes(detail, names))
  }
}
