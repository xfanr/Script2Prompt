import { createCharacterAsset, DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE, DEFAULT_OUTFIT_NAME } from './defaults'
import { initializeCharacterScopes } from './characterScopes'
import { shotDetails } from './shotVersions'
import type { AppState, CharacterAsset, CharacterOutfit, Episode, Shot, UnitCharacter } from './types'
import type { UiEmojiName } from './uiEmoji'

export function characterTypeEmoji(asset?: Pick<CharacterAsset, 'isMain' | 'isEnsemble'>): UiEmojiName {
  return asset?.isMain ? '😎' : asset?.isEnsemble ? '👥' : '🙂'
}

export function characterAssetsFor(state: AppState, episode: Episode): CharacterAsset[] {
  return state.episodeGroups.find(group => group.id === episode.groupId)?.characters ?? episode.characters
}

export function initializeSharedCharacters(state: AppState, episode: Episode) {
  const group = state.episodeGroups.find(group => group.id === episode.groupId)
  const episodes = group ? state.episodes.filter(item => item.groupId === group.id) : [episode]
  if (group && group.characters === null) {
    const sources = [episode, ...episodes.filter(item => item.id !== episode.id).sort((a, b) => Number(a.title.match(/\d+/)?.[0] ?? 0) - Number(b.title.match(/\d+/)?.[0] ?? 0))]
    group.characters = []
    for (const source of sources) {
      for (const asset of source.characters) {
        if (!group.characters.some(item => item.name === asset.name)) group.characters.push(asset)
      }
    }
  }
  const assets = characterAssetsFor(state, episode)
  const byName = new Map(assets.map(asset => [asset.name, asset]))
  const byId = new Map(assets.map(asset => [asset.id, asset]))
  function add(asset: CharacterAsset) {
    assets.push(asset)
    byName.set(asset.name, asset)
    byId.set(asset.id, asset)
  }
  for (const item of episodes) {
    for (const asset of item.characters) {
      if (!byName.has(asset.name)) add(asset)
    }
    for (const shot of item.shots) for (const detail of shotDetails(shot)) {
      for (const character of detail.characters) {
        let asset = (character.characterId && byId.get(character.characterId)) || byName.get(character.name)
        if (!asset && character.name.trim()) {
          asset = createCharacterAsset(character.name.trim())
          asset.availableUnits = null
          add(asset)
        }
        character.characterId = asset?.id ?? null
        if (asset) character.name = asset.name
      }
    }
    if (group && item.characters.length) item.characters = []
  }
  initializeCharacterScopes(state, episode, assets)
}

export function characterAppearance(asset: CharacterAsset, episodeId: string, shot: Pick<Shot, 'characters' | 'unitNumber'>, unitCharacters: UnitCharacter[] = []) {
  const character = shot.characters.find(c => c.characterId === asset.id || c.name === asset.name)
  const selection = unitCharacters.find(c => c.characterId === asset.id)?.outfitId
  const unitOutfit = selection ? asset.outfits.find(outfit => outfit.id === selection) ?? (selection === 'original' ? asset.outfits[0] : undefined)
    : asset.outfits?.find(outfit => outfit.units.some(unit => unit.episodeId === episodeId && unit.unitNumber === shot.unitNumber))
  const outfit = character?.outfitId ? asset.outfits.find(outfit => outfit.id === character.outfitId) ?? (character.outfitId === 'original' ? asset.outfits[0] : undefined) : unitOutfit
  const appearance = asset.outfits.length > 1 ? outfit : asset
  const note = appearance?.note
  const description = appearance?.appearanceDescription ?? ''
  const appearanceEnabled = asset.isEnsemble || (appearance?.appearanceDescriptionEnabled === true && description.trim().length > 0)
  const includeAppearance = asset.isEnsemble || (!character?.voiceOnly && appearanceEnabled && character?.includeAppearance !== false)
  return {
    appearanceEnabled,
    includeAppearance,
    outfitId: outfit?.id ?? null,
    unitOutfitId: unitOutfit?.id ?? null,
    unitOutfitName: asset.outfits.length > 1 ? unitOutfit?.note || '待分配' : asset.note || DEFAULT_OUTFIT_NAME,
    outfitName: appearance ? appearance.note || DEFAULT_OUTFIT_NAME : '',
    description: asset.isEnsemble ? description.trim() || DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE : includeAppearance ? description : '',
    referenceName: appearance ? (note && note !== DEFAULT_OUTFIT_NAME ? `${asset.name}（${note}）` : asset.name) : null,
  }
}

export function missingEnsembleAppearance(description: string, outfits: CharacterOutfit[]) {
  if (outfits.length < 2) return !description.trim()
  return outfits.some(outfit => !outfit.appearanceDescription.trim())
}

export function shotOutfitSelection(outfits: CharacterOutfit[], unitOutfitId: string | null, shotOutfitId?: string | null) {
  const findOutfit = (id: string | null | undefined) => outfits.find(outfit => outfit.id === id) ?? (id === 'original' ? outfits[0] : undefined)
  const unitOutfit = findOutfit(unitOutfitId)
  const fixedOutfit = findOutfit(shotOutfitId)
  const selectedOutfit = shotOutfitId ? fixedOutfit : unitOutfit
  const value = fixedOutfit && fixedOutfit === unitOutfit ? '' : fixedOutfit?.id ?? shotOutfitId ?? ''
  const options = outfits.map(outfit => ({
    value: outfit === unitOutfit ? '' : outfit.id,
    label: outfit.note || '未命名服装',
  }))
  if (!unitOutfit) options.push({ value: '', label: '待分配' })
  return {
    value,
    label: selectedOutfit ? selectedOutfit.note || '未命名服装' : '待分配',
    options: options.map(option => ({ ...option, selected: option.value === value })),
  }
}

export function characterUnits(state: AppState, episode: Episode, asset: CharacterAsset) {
  const episodes = state.episodes.filter(item => episode.groupId ? item.groupId === episode.groupId : item.id === episode.id)
    .sort((a, b) => Number(a.title.match(/\d+/)?.[0] ?? 0) - Number(b.title.match(/\d+/)?.[0] ?? 0))
  return episodes.flatMap(item => [...new Set([...item.units?.filter(unit => unit.characters.some(c => c.characterId === asset.id && (asset.isEnsemble || !c.voiceOnly))).map(unit => unit.unitNumber) ?? [],
    ...item.shots.filter(shot => shotDetails(shot).some(detail => detail.characters.some(character =>
      (asset.isEnsemble || !character.voiceOnly) && (character.characterId === asset.id || character.name === asset.name)))).map(shot => shot.unitNumber)])]
    .sort((a, b) => a - b).map(unitNumber => ({ episodeId: item.id, unitNumber, label: `${Number(item.title.match(/\d+/)?.[0] ?? 0)}-${unitNumber}` })))
}

export function outfitNameError(asset: Pick<CharacterAsset, 'name' | 'outfits'>) {
  if (asset.outfits.length < 2) return ''
  const notes = asset.outfits.map(outfit => outfit.note.trim())
  if (notes.includes('')) return `请为「${asset.name}」的每套服装填写名称`
  if (new Set(notes).size !== notes.length) return `「${asset.name}」的服装名称不能重复`
  return ''
}

export function validateCharacterOutfits(state: AppState, episode: Episode, asset: CharacterAsset): string {
  if (asset.outfits.length < 2) return ''
  const error = outfitNameError(asset)
  if (error) return error
  for (const unit of characterUnits(state, episode, asset)) {
    const count = asset.outfits.filter(outfit => outfit.units.some(item => item.episodeId === unit.episodeId && item.unitNumber === unit.unitNumber)).length
    if (count !== 1) return `请为单元 ${unit.label} 分配一套服装`
  }
  return ''
}
