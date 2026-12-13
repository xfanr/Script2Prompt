import { shotDocumentSchema } from './shotDocument'
import { DEFAULT_SHOT_DURATION_LIMIT, SHOT_DURATION_LIMITS } from './types'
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
    content, durationLimitSeconds, showOutputSeconds,
    scenes, characters, referenceShotNumber, referenceEpisodeId, usePositionReference, useReverseAngle,
  } = detail
  return {
    content, durationLimitSeconds, showOutputSeconds,
    scenes, characters, referenceShotNumber, referenceEpisodeId, usePositionReference, useReverseAngle,
  }
}

export function selectShotVersion(shot: Shot, version: ShotDetailVersion) {
  if (!version.detail) return
  activeShotVersion(shot).detail = shotDetailFields(shot)
  Object.assign(shot, shotDetailFields(version.detail))
  version.detail = null
}

export function normalizeShotDetails(shot: Shot, normalizeMaterials: (detail: ShotDetail) => void) {
  if (!shot.detailVersions?.length) shot.detailVersions = [{ id: shot.id, detail: null }]
  if (shot.detailVersions.filter(version => version.detail === null).length !== 1) throw Error('分镜版本缺少唯一的当前版本')
  for (const detail of shotDetails(shot)) {
    detail.content = shotDocumentSchema.parse(detail.content)
    if (!SHOT_DURATION_LIMITS.includes(detail.durationLimitSeconds)) detail.durationLimitSeconds = DEFAULT_SHOT_DURATION_LIMIT
    normalizeMaterials(detail)
  }
}
