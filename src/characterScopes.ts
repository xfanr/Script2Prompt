import { projectDocument } from './shotDocument'
import type { AppState, CharacterAsset, CharacterUnit, Episode } from './types'
import { shotReferenceRanges } from './shotBlocks'
import { shotDetails } from './shotVersions'

export function episodeCharacterUnits(episode: Episode): CharacterUnit[] {
  return [...new Set([...(episode.units ?? []).map(unit => unit.unitNumber), ...episode.shots.map(shot => shot.unitNumber)])].sort((a, b) => a - b)
    .map(unitNumber => ({ episodeId: episode.id, unitNumber }))
}

export function initializeProjectScopes(state: AppState) {
  const groups = new Map(state.episodeGroups.map(group => [group.id, group.characters]))
  const seen = new Set<CharacterAsset[]>()
  for (const episode of state.episodes) {
    const assets = (episode.groupId ? groups.get(episode.groupId) : null) ?? episode.characters
    if (seen.has(assets)) continue
    seen.add(assets)
    initializeCharacterScopes(state, episode, assets, false)
  }
}

export function initializeCharacterScopes(state: AppState, episode: Episode, assets: CharacterAsset[], includeUnused = true) {
  const pending = assets.filter(asset => asset.availableUnits === null)
  if (!pending.length) return
  const episodes = state.episodes.filter(item => episode.groupId ? item.groupId === episode.groupId : item.id === episode.id)
  const usage = episodes.map(item => {
    const ids = new Set<string>()
    const names = referencedCharacterNames(item, ids)
    return { item, ids, names }
  })
  for (const asset of pending) {
    const used = usage.filter(({ ids, names }) => ids.has(asset.id) || names.has(asset.name))
    if (used.length) asset.availableUnits = used.flatMap(({ item }) => episodeCharacterUnits(item))
    else if (includeUnused) asset.availableUnits = episodeCharacterUnits(episode)
  }
}

export function characterAvailableInUnit(asset: CharacterAsset, episodeId: string, unitNumber: number) {
  return asset.isMain || Boolean(asset.availableUnits?.some(unit => unit.episodeId === episodeId && unit.unitNumber === unitNumber))
}

export function referencedCharacterNames(episode: Pick<Episode, 'shots'>, ids?: Set<string>): Set<string> {
  const names = new Set<string>()
  for (const shot of episode.shots) {
    for (const detail of shotDetails(shot)) {
      for (const character of detail.characters) {
        names.add(ids ? character.name : character.name.trim())
        if (character.characterId) ids?.add(character.characterId)
      }
      const { text, inlineBlocks } = projectDocument(detail.content)
      for (const { label } of shotReferenceRanges(text, inlineBlocks)) {
        names.add(label.replace(/\.[a-z\d]+$/i, '').replace(/\.+$/u, '').trim())
      }
    }
  }
  return names
}

const characterCollator = new Intl.Collator('zh-CN', { sensitivity: 'base', numeric: true })
export function compareCharacterAssets(a: CharacterAsset, b: CharacterAsset, referenced?: ReadonlySet<string>) {
  const rank = (asset: CharacterAsset) => asset.isMain ? 0 : asset.isEnsemble ? 2 : 1
  return rank(a) - rank(b)
    || Number(referenced?.has(b.name.trim()) ?? false) - Number(referenced?.has(a.name.trim()) ?? false)
    || characterCollator.compare(a.name, b.name)
}

export function extendCharacterScopes(assets: CharacterAsset[], candidate: Episode, previous?: Episode) {
  for (const shot of candidate.shots) for (const detail of shotDetails(shot)) for (const character of detail.characters) {
    const asset = assets.find(asset => asset.id === character.characterId || asset.name === character.name)
    if (!asset || asset.isMain || characterAvailableInUnit(asset, candidate.id, shot.unitNumber)) continue
    const alreadyUsed = previous?.groupId === candidate.groupId && previous.shots.some(item => item.id === shot.id && item.unitNumber === shot.unitNumber
      && shotDetails(item).some(detail => detail.characters.some(item => item.characterId === asset.id || item.name === asset.name)))
    if (!alreadyUsed) (asset.availableUnits ??= []).push({ episodeId: candidate.id, unitNumber: shot.unitNumber })
  }
}

export function mapCharacterUnitReferences(asset: CharacterAsset, map: (units: CharacterUnit[]) => CharacterUnit[]) {
  if (asset.availableUnits !== null) asset.availableUnits = map(asset.availableUnits)
  for (const outfit of asset.outfits) outfit.units = map(outfit.units)
}

export function pruneCharacterScopes(state: AppState) {
  const units = new Map(state.episodes.map(episode => [episode.id, { groupId: episode.groupId, numbers: new Set(episodeCharacterUnits(episode).map(unit => unit.unitNumber)) }]))
  const owners = [...state.episodeGroups.map(group => ({ groupId: group.id, episodeId: null, assets: group.characters ?? [] })),
    ...state.episodes.map(episode => ({ groupId: episode.groupId, episodeId: episode.id, assets: episode.characters }))]
  for (const owner of owners) {
    for (const asset of owner.assets) {
      if (asset.availableUnits === null) continue
      asset.availableUnits = asset.availableUnits.filter(unit => {
        const episode = units.get(unit.episodeId)
        return episode?.numbers.has(unit.unitNumber) && (owner.groupId ? episode.groupId === owner.groupId : unit.episodeId === owner.episodeId)
      })
    }
  }
}
