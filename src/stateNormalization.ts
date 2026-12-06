import { activePromptProfile, cloneGlobalConfig, migrateLegacyGlobalConfig, normalizeGlobalConfig, normalizeReferenceMode } from './config'
import { APP_VERSION, createEpisodeProductionData, createPromptReview, createSceneConfig, normalizeCharacterAssets, normalizeShotSceneSelection, promoteEpisodeToProject, SLASH_COMMENT_VERSION, stripLegacyShotConnections } from './defaults'
import { normalizeSceneAssets, remapSceneUnitNumbers } from './sceneAssets'
import { linkedSourceShotIds, visibleShotCards } from './neighborUnits'
import { initializeCharacterScopes, mapCharacterUnitReferences, pruneCharacterScopes } from './characterScopes'
import { normalizeMaterialConfirmations } from './defaults'
import { compactShotUnitNumbers, reconcileShotReferences, normalizeShotUnitNumber } from './shotNumber'
import { identifyLegacyShotBlocks, reconcileTimingSegments } from './timing'
import { normalizeShotInlineBlocks } from './shotBlocks'
import { normalizeShotTimeSettings } from './precisionTiming'
import { migrateBracketComments, migrateLegacyFirstFrame } from './firstFrame'
import { normalizePointInvoices } from './pointLedger'
import { normalizeGroupResults } from './groupResults'
import { normalizeSplitScriptText } from './episodeScript'
import { clearInteriorEpisodeContacts } from './episodeContacts'
import { clearInteriorSplitEpisodeNumbers, normalizeSplitEpisodeNumber } from './episodeSplits'
import { normalizeEpisodeUnits, normalizePreparation } from './scriptPreparation'
import type { AppState, EpisodeProductionData, GlobalConfig, PromptReview, SceneAsset, SceneConfig, ShotViewMode } from './types'

const shotViewModes: ShotViewMode[] = ['expanded', 'single-expanded']

function normalizeShotScene(scene: SceneConfig, assets: SceneAsset[]): SceneConfig {
  const asset = assets.find((item) => item.name === scene.name && (scene.time == null || item.time === scene.time))

  return {
    ...scene,
    name: scene.name ?? '',
    time: scene.time ?? asset?.time ?? '白天',
    space: scene.space === '无' || scene.space === '室外' || scene.space === '室内'
      ? scene.space
      : asset?.space ?? '室内',
    statusText: typeof scene.statusText === 'string' ? scene.statusText : '',
  }
}

function normalizeShotScenes(scenes: unknown, assets: SceneAsset[]): SceneConfig[] {
  if (!Array.isArray(scenes)) {
    return [createSceneConfig()]
  }

  const normalized = scenes
    .filter((scene): scene is SceneConfig => Boolean(scene) && typeof scene === 'object')
    .map((scene) => normalizeShotScene(scene, assets))

  return normalizeShotSceneSelection(normalized)
}

function normalizePromptReview(review: unknown): PromptReview {
  if (!review || typeof review !== 'object') {
    return createPromptReview()
  }

  const value = review as Partial<PromptReview>
  const rating = typeof value.rating === 'number' && Number.isFinite(value.rating)
    ? Math.max(0, Math.min(5, Math.round(value.rating)))
    : 0
  const drawCount = typeof value.drawCount === 'number' && Number.isFinite(value.drawCount)
    ? Math.max(1, Math.min(8, Math.round(value.drawCount * 2) / 2))
    : 1

  return {
    rating,
    drawCount,
    notePrefix: typeof value.notePrefix === 'string' ? value.notePrefix : '',
    note: typeof value.note === 'string' ? value.note : '',
  }
}

function normalizeEpisodeProductionData(data: unknown): EpisodeProductionData {
  if (!data || typeof data !== 'object') {
    return createEpisodeProductionData()
  }

  const value = data as Partial<EpisodeProductionData>

  return {
    pointUsage: typeof value.pointUsage === 'number' && Number.isFinite(value.pointUsage) ? Math.max(0, Math.round(value.pointUsage)) : 0,
    pointCost: typeof value.pointCost === 'number' && Number.isFinite(value.pointCost) ? Math.max(0, Number(value.pointCost.toFixed(4))) : 0,
    productionDate: typeof value.productionDate === 'string' ? value.productionDate : '',
  }
}

export function normalizeAppState(value: unknown, defaultGlobalConfig: GlobalConfig, legacyCommentFiles?: {
  settings: boolean
  groups: ReadonlySet<string>
  episodes: ReadonlySet<string>
}): AppState {
    const parsed = JSON.parse(JSON.stringify(value)) as AppState
    const storedVersion = parsed?.version

    if (!Number.isInteger(storedVersion) || storedVersion < 1 || storedVersion > APP_VERSION || !Array.isArray(parsed.episodes) || !parsed.globalConfig) {
      throw new Error('存档格式无效或版本不受支持')
    }

    const legacyGlobalConfig = parsed.globalConfig as unknown as { autoCollapseCompletedShots?: boolean }
    const storedShotViewMode = parsed.shotViewMode as unknown
    parsed.shotViewMode = shotViewModes.includes(storedShotViewMode as ShotViewMode)
      ? storedShotViewMode as ShotViewMode
      : 'expanded'
    parsed.singleExpandedShotId = typeof parsed.singleExpandedShotId === 'string'
      ? parsed.singleExpandedShotId
      : null
    delete legacyGlobalConfig.autoCollapseCompletedShots
    const legacyComments = storedVersion < SLASH_COMMENT_VERSION
    const normalizedGlobalConfig = storedVersion < 3
      ? migrateLegacyGlobalConfig(parsed.globalConfig, storedVersion, defaultGlobalConfig)
      : normalizeGlobalConfig(parsed.globalConfig, legacyComments || legacyCommentFiles?.settings)

    parsed.globalConfig = normalizedGlobalConfig ?? cloneGlobalConfig(defaultGlobalConfig)
    parsed.version = APP_VERSION
    parsed.pointInvoices = normalizePointInvoices(parsed.pointInvoices)
    parsed.episodeGroups ??= []
    parsed.episodeGroups.forEach((group) => {
      group.preparation = normalizePreparation(group.preparation, legacyComments || legacyCommentFiles?.groups.has(group.id))
      group.confirmedMaterialReferences = normalizeMaterialConfirmations(group.confirmedMaterialReferences)
      group.characters = group.characters == null ? null : normalizeCharacterAssets(group.characters)
      group.starred ??= false
      group.archived ??= false
      group.fullName = typeof group.fullName === 'string' ? group.fullName : ''
      group.results = normalizeGroupResults(group.results)
      group.colorGrading = group.colorGrading === true
      group.filter = group.filter === true
      group.referenceMode = normalizeReferenceMode(group.referenceMode)
      group.promptProfileId = activePromptProfile(parsed.globalConfig, group.promptProfileId).id
    })

    const groupIds = new Set(parsed.episodeGroups.map((group) => group.id))

    parsed.episodes.forEach((episode) => {
      const legacyEpisodeComments = legacyComments || legacyCommentFiles?.episodes.has(episode.id)
      episode.preparation = normalizePreparation(episode.preparation, legacyEpisodeComments)
      episode.showPreviousEpisodeUnit = episode.showPreviousEpisodeUnit === true
      episode.showNextEpisodeUnit = episode.showNextEpisodeUnit === true
      episode.confirmedMaterialReferences = normalizeMaterialConfirmations(episode.confirmedMaterialReferences)
      episode.groupId = groupIds.has(episode.groupId ?? '') ? episode.groupId : null
      episode.starred ??= false
      episode.contactPerson = typeof episode.contactPerson === 'string' ? episode.contactPerson.trim() : ''
      episode.splitEpisodeNumber = normalizeSplitEpisodeNumber(episode.splitEpisodeNumber)
      episode.characters = normalizeCharacterAssets(episode.characters)
      episode.scenes = normalizeSceneAssets(episode.scenes)
      episode.props ??= []
      episode.productionData = normalizeEpisodeProductionData(episode.productionData)
      episode.scriptText = typeof episode.scriptText === 'string' ? episode.scriptText : ''
      episode.extractedDialogueText = typeof episode.extractedDialogueText === 'string' ? episode.extractedDialogueText : null
      episode.shots?.forEach((shot) => {
        stripLegacyShotConnections(shot)
        shot.text = typeof shot.text === 'string' ? shot.text.replace(/\r\n?/g, '\n') : ''
        if (legacyEpisodeComments) shot.text = migrateBracketComments(shot.text)
        shot.remark = typeof shot.remark === 'string' ? shot.remark : ''
        const hadStoredThirtySecondMode = typeof shot.thirtySecondMode === 'boolean'
        shot.thirtySecondMode = hadStoredThirtySecondMode ? shot.thirtySecondMode : true
        shot.unitNumber = normalizeShotUnitNumber(shot.unitNumber)
        shot.referenceEpisodeId = typeof shot.referenceEpisodeId === 'string' ? shot.referenceEpisodeId : null
        shot.scenes = normalizeShotScenes(shot.scenes, episode.scenes)
        shot.usePositionReference = shot.usePositionReference === true
        shot.useReverseAngle = false
        const hadStoredFirstFrameMode = typeof shot.firstFrameMode === 'boolean'
        shot.firstFrameMode = hadStoredFirstFrameMode ? shot.firstFrameMode : false
        shot.characters ??= []
        shot.characters.forEach((character) => {
          character.characterId = typeof character.characterId === 'string' ? character.characterId : null
          character.outfitId = typeof character.outfitId === 'string' ? character.outfitId : null
          character.voiceOnly = character.voiceOnly === true
          character.includeAppearance = typeof character.includeAppearance === 'boolean' ? character.includeAppearance : undefined
          character.statusText ??= ''
          delete (character as typeof character & { statusBindingId?: unknown }).statusBindingId
        })
        const timingNames = [
          ...(parsed.episodeGroups.find(group => group.id === episode.groupId)?.characters ?? episode.characters).map(character => character.name),
          ...shot.characters.map(character => character.name),
        ]
        shot.inlineBlocks = shot.inlineBlocks === undefined
          ? identifyLegacyShotBlocks(shot.text, timingNames, shot.timingSegments)
          : normalizeShotInlineBlocks(shot.inlineBlocks, shot.text)
        Object.assign(shot, normalizeShotTimeSettings(shot, shot.precisionTiming))
        migrateLegacyFirstFrame(shot)
        shot.timingSegments = reconcileTimingSegments(
          shot.text,
          timingNames,
          shot.timingSegments,
          shot.inlineBlocks,
        )
        shot.review = normalizePromptReview(shot.review)
      })
      const unitMap = Array.isArray(episode.units) && episode.units.length
        ? new Map([...episode.units.map(unit => [unit.unitNumber, unit.unitNumber] as const), ...(episode.shots ?? []).map(shot => [shot.unitNumber, shot.unitNumber] as const)])
        : compactShotUnitNumbers(episode.shots ?? [])
      remapSceneUnitNumbers(episode.scenes, unitMap)
      const assets = parsed.episodeGroups.find(group => group.id === episode.groupId)?.characters ?? episode.characters
      for (const asset of assets) mapCharacterUnitReferences(asset, units => units.filter(unit => unit.episodeId !== episode.id || unitMap.has(unit.unitNumber))
        .map(unit => unit.episodeId === episode.id ? { ...unit, unitNumber: unitMap.get(unit.unitNumber)! } : unit))
      episode.splitScriptText = normalizeSplitScriptText(episode.splitScriptText, episode.shots ?? [])
      episode.units = normalizeEpisodeUnits(episode.units, episode, assets)
      episode.shots.forEach(shot => { shot.unitId = episode.units.find(unit => unit.unitNumber === shot.unitNumber)?.id ?? null })
      if (!episode.groupId) parsed.episodeGroups.push(promoteEpisodeToProject(episode, parsed.globalConfig.prompt))
    })

    for (const episode of parsed.episodes) initializeCharacterScopes(parsed, episode, parsed.episodeGroups.find(group => group.id === episode.groupId)?.characters ?? episode.characters, false)
    reconcileShotReferences(parsed.episodes)
    pruneCharacterScopes(parsed)
    clearInteriorEpisodeContacts(parsed.episodes)
    clearInteriorSplitEpisodeNumbers(parsed.episodes)
    const activeEpisode = parsed.episodes.find((episode) => episode.id === parsed.activeEpisodeId) ?? parsed.episodes[0]
    parsed.activeEpisodeId = activeEpisode?.id ?? ''
    parsed.lastSavedAt = typeof parsed.lastSavedAt === 'string' ? parsed.lastSavedAt : null
    const linked = linkedSourceShotIds(parsed)
    const selectableCards = activeEpisode ? visibleShotCards(parsed, activeEpisode)
      .filter(card => card.region !== 'current' || !linked.has(card.shot.id)) : []
    const hasSelectedShot = selectableCards.some(card => card.shot.id === parsed.singleExpandedShotId)

    if (!hasSelectedShot) {
      parsed.singleExpandedShotId = selectableCards.find(card => card.region === 'current')?.shot.id ?? null
    }

    return parsed
}
