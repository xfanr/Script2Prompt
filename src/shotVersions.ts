import { migrateBracketComments, migrateLegacyFirstFrame } from './firstFrame'
import { migrateTimingBlocks, normalizeShotTimeSettings } from './precisionTiming'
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
  const { text, thirtySecondMode, firstFrameMode, firstFrameLayout, timingSegments, inlineBlocks, timingDisplay, timingBlocks, precisionTiming } = detail
  return { text, thirtySecondMode, firstFrameMode, firstFrameLayout, timingSegments, inlineBlocks, timingDisplay, timingBlocks, precisionTiming }
}

export function selectShotVersion(shot: Shot, version: ShotDetailVersion) {
  if (!version.detail) return
  activeShotVersion(shot).detail = shotDetailFields(shot)
  Object.assign(shot, shotDetailFields(version.detail))
  version.detail = null
}

export function normalizeShotDetails(shot: Shot, timingNames: string[], legacyComments = false) {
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

  for (const detail of shotDetails(shot)) {
    detail.text = typeof detail.text === 'string' ? detail.text.replace(/\r\n?/g, '\n') : ''
    if (legacyComments) detail.text = migrateBracketComments(detail.text)
    detail.thirtySecondMode = detail.thirtySecondMode !== false
    detail.firstFrameMode = detail.firstFrameMode === true
    detail.inlineBlocks = detail.inlineBlocks === undefined
      ? identifyLegacyShotBlocks(detail.text, timingNames, detail.timingSegments)
      : normalizeShotInlineBlocks(detail.inlineBlocks, detail.text)
    Object.assign(detail, normalizeShotTimeSettings(detail, detail.precisionTiming))
    migrateLegacyFirstFrame(detail)
    migrateTimingBlocks(detail)
    Object.assign(detail, normalizeDialogueNotes(detail, timingNames))
  }
}
