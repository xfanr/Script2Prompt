import { computed, isReactive, type ComputedRef } from 'vue'
import { consecutiveEpisodeGroups } from './episodeSplits'
import type { Episode, ShotMaterials } from './types'
import { episodeNumber } from './episodeContacts'
import { shotDetails } from './shotVersions'

export function continuousEpisodes(episodes: Episode[], current: Episode) {
  const number = episodeNumber(current.title)
  if (!number) return [current]
  const group = episodes.filter(episode => episode.groupId === current.groupId)
  const { first, last } = continuousRange(group.map(episode => episodeNumber(episode.title)), number)
  return group.filter(episode => {
    const value = episodeNumber(episode.title)
    return value >= first && value <= last
  }).sort((a, b) => episodeNumber(a.title) - episodeNumber(b.title))
}

export function continuousRange(values: number[], number: number) {
  const numbers = new Set(values)
  let first = number
  let last = number
  while (numbers.has(first - 1) && first > 1) first--
  while (numbers.has(last + 1)) last++
  return { first, last }
}

export function normalizeShotUnitNumber(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 1
}

export function normalizeReferenceShotNumber(value: unknown, shotCount: number) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= shotCount ? value : null
}

export function reconcileShotReferences(episodes: Episode[]) {
  const projects = new Map<Episode['groupId'], Episode[]>()
  for (const ep of episodes) {
    const group = projects.get(ep.groupId) ?? []
    group.push(ep)
    projects.set(ep.groupId, group)
  }
  for (const group of projects.values()) {
    group.sort((a, b) => episodeNumber(a.title) - episodeNumber(b.title))
    for (const range of consecutiveEpisodeGroups(group)) {
      const sources = new Map(range.map(ep => [ep.id, ep]))
      for (const episode of range) for (const shot of episode.shots) for (const detail of shotDetails(shot)) {
        const source = detail.referenceEpisodeId ? sources.get(detail.referenceEpisodeId) : episode
        const number = normalizeReferenceShotNumber(detail.referenceShotNumber, source?.shots.length ?? 0)
        const id = number !== null && source && source !== episode ? source.id : null
        if (detail.referenceShotNumber !== number) detail.referenceShotNumber = number
        if (detail.referenceEpisodeId !== id) detail.referenceEpisodeId = id
      }
    }
  }
}

export function formatShotReference(episode: Episode, shotIndex: number, episodes: Episode[] = [episode], detail: ShotMaterials = episode.shots[shotIndex]) {
  const source = detail.referenceEpisodeId ? episodes.find(item => item.id === detail.referenceEpisodeId)! : episode
  return formatShotNumber(source, (detail.referenceShotNumber ?? shotIndex + 1) - 1)
}

export function compactShotUnitNumbers(shots: Array<{ unitNumber?: unknown }>) {
  const unitMap = new Map<number, number>()

  shots.forEach((shot) => {
    const sourceUnitNumber = normalizeShotUnitNumber(shot.unitNumber)
    let compactedUnitNumber = unitMap.get(sourceUnitNumber)

    if (!compactedUnitNumber) {
      compactedUnitNumber = unitMap.size + 1
      unitMap.set(sourceUnitNumber, compactedUnitNumber)
    }

    shot.unitNumber = compactedUnitNumber
  })
  return unitMap
}

// The editor requests the same numbers across the list, menus and video history.
const shotNumbers = new WeakMap<Episode, ComputedRef<string[]>>()

export function formatShotNumber(episode: Episode, shotIndex: number) {
  if (!isReactive(episode)) {
    const shot = episode.shots[shotIndex]
    if (!shot) return ''
    const unit = normalizeShotUnitNumber(shot.unitNumber)
    let n = 0
    for (let i = 0; i <= shotIndex; i++) if (normalizeShotUnitNumber(episode.shots[i].unitNumber) === unit) n++
    return `${episodeNumber(episode.title)}-${unit}-${n}`
  }
  let labels = shotNumbers.get(episode)
  if (!labels) {
    labels = computed(() => {
      const prefix = episodeNumber(episode.title)
      const counts = new Map<number, number>()
      return episode.shots.map(shot => {
        const unit = normalizeShotUnitNumber(shot.unitNumber)
        const next = (counts.get(unit) ?? 0) + 1
        counts.set(unit, next)
        return `${prefix}-${unit}-${next}`
      })
    })
    shotNumbers.set(episode, labels)
  }
  return labels.value[shotIndex] ?? ''
}
