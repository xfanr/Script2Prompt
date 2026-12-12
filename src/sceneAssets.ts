import { createSceneAsset, sceneAssetKey } from './defaults'
import { shotDetails } from './shotVersions'
import type { EpisodeUnit, PreparedEpisode, SceneAsset, Shot } from './types'

export function normalizeSceneAssets(value: unknown): SceneAsset[] {
  if (!Array.isArray(value)) return []
  const scenes = new Map<string, SceneAsset>()
  for (const item of value) {
    const name = typeof item === 'string' ? item.trim() : typeof item?.name === 'string' ? item.name.trim() : ''
    if (!name) continue
    const scene = createSceneAsset(name, item.time === '深夜' ? '深夜' : '白天', item.space === '室外' || item.space === '无' ? item.space : '室内')
    if (Array.isArray(item.availableUnits)) scene.availableUnits = [...new Set<number>(item.availableUnits.filter((unit: unknown) => typeof unit === 'number' && Number.isInteger(unit) && unit > 0))]
    const key = sceneAssetKey(scene)
    if (!scenes.has(key)) scenes.set(key, scene)
  }
  return [...scenes.values()]
}

export function preparedSceneAssets(episode: PreparedEpisode) {
  const scenes = [...(episode.scenes ?? []), ...episode.units.flatMap(unit => unit.scenes)]
  return scenes.filter((scene, index) => scenes.findIndex(item => sceneAssetKey(item) === sceneAssetKey(scene)) === index)
}

export function remapSceneUnitNumbers(scenes: SceneAsset[], units: ReadonlyMap<number, number>) {
  for (const scene of scenes) {
    if (scene.availableUnits) scene.availableUnits = scene.availableUnits.filter(number => units.has(number)).map(number => units.get(number)!)
  }
}

export function saveSceneAsset(scenes: SceneAsset[], scene: SceneAsset, oldKey: string | undefined, availableUnits: number[], keep: boolean) {
  const index = scenes.findIndex(item => sceneAssetKey(item) === (oldKey ?? sceneAssetKey(scene)))
  if (index >= 0) scenes[index] = { ...scene, availableUnits }
  else if (keep || availableUnits.length) scenes.push({ ...scene, availableUnits })
}

export function renameSceneSelection(units: EpisodeUnit[], shots: Shot[], oldKey: string, scene: SceneAsset) {
  const { name, time, space } = scene
  const key = sceneAssetKey(scene)
  for (const unit of units) {
    unit.scenes = unit.scenes.map(item => sceneAssetKey(item) === oldKey ? { name, time, space } : item)
    if (unit.defaultSceneKey === oldKey) unit.defaultSceneKey = key
  }
  for (const shot of shots) for (const detail of shotDetails(shot)) for (const item of detail.scenes) {
    if (sceneAssetKey(item) === oldKey) Object.assign(item, { name, time, space })
  }
}
