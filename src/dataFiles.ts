import { restoreEpisode, storeEpisode, type StoredEpisode } from './shotDocument'
import { activePromptProfile, cloneGlobalConfig, normalizeGlobalConfig } from './config'
import { APP_VERSION, LEGACY_EPISODE_PROJECT_PREFIX, SHOT_DOCUMENT_VERSION, SLASH_COMMENT_VERSION } from './defaults'
import { normalizeAppState } from './stateNormalization'
import { normalizePointInvoices } from './pointLedger'
import type { AppState, Episode, EpisodeGroup, GlobalConfig, PointInvoice } from './types'

export const FILE_FORMAT_VERSION = 1
export interface SettingsFile {
  formatVersion: 1
  appVersion: number
  kind: 'settings'
  globalConfig: GlobalConfig
  pointInvoices?: PointInvoice[]
}
export interface GroupFile {
  formatVersion: 1
  appVersion: number
  kind: 'group'
  group: (Omit<EpisodeGroup, 'promptProfileId'> & { promptProfileSlot: number; promptProfileId?: string }) | null
  episodes: (Episode | StoredEpisode)[]
}
export type DataFile = SettingsFile | GroupFile
export const groupFilePath = (id: string) => `groups/${encodeURIComponent(id)}.json`

export function buildDataFiles(state: AppState): Map<string, DataFile> {
  const files = new Map<string, DataFile>()
  files.set('settings.json', {
    formatVersion: FILE_FORMAT_VERSION, appVersion: APP_VERSION, kind: 'settings',
    globalConfig: state.globalConfig,
    pointInvoices: state.pointInvoices,
  })
  for (const group of [null, ...state.episodeGroups]) {
    const { promptProfileId, ...metadata } = group ?? { promptProfileId: '' }
    const file: GroupFile = {
      formatVersion: FILE_FORMAT_VERSION, appVersion: APP_VERSION, kind: 'group',
      group: group ? {
        ...metadata as Omit<EpisodeGroup, 'promptProfileId'>,
        promptProfileId: group.promptProfileId,
        promptProfileSlot: Math.max(0, state.globalConfig.prompt.profiles.findIndex((profile) => profile.id === promptProfileId)),
      } : null,
      episodes: state.episodes.filter(episode => episode.groupId === (group?.id ?? null))
        .map(episode => state.version < SHOT_DOCUMENT_VERSION ? episode : storeEpisode(episode, group?.characters ?? episode.characters)),
    }
    files.set(group ? groupFilePath(group.id) : 'ungrouped.json', file)
  }
  return files
}

function object(value: unknown): value is Record<string, any> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function parseDataFile(text: string, path: string): DataFile {
  try {
    const value: unknown = JSON.parse(text)
    if (!object(value) || value.formatVersion !== FILE_FORMAT_VERSION
      || !Number.isInteger(value.appVersion) || value.appVersion < 1 || value.appVersion > APP_VERSION) throw new Error()
    if (path === 'settings.json') {
      if (value.kind !== 'settings' || !normalizeGlobalConfig(value.globalConfig)) throw new Error()
      normalizePointInvoices(value.pointInvoices)
      return value as unknown as SettingsFile
    }
    if (value.kind !== 'group' || !Array.isArray(value.episodes)) throw new Error()
    const group = value.group
    if (path === 'ungrouped.json') {
      if (group !== null) throw new Error()
    } else if (!object(group) || typeof group.id !== 'string' || !group.id
      || groupFilePath(group.id) !== path || typeof group.title !== 'string'
      || typeof group.archived !== 'boolean' || typeof group.starred !== 'boolean'
      || (group.promptProfileId !== undefined && typeof group.promptProfileId !== 'string')
      || !Number.isInteger(group.promptProfileSlot) || group.promptProfileSlot < 0) throw new Error()
    const ids = new Set<string>()
    for (const episode of value.episodes) {
      if (!object(episode) || typeof episode.id !== 'string' || !episode.id || ids.has(episode.id)
        || typeof episode.title !== 'string' || episode.groupId !== (group?.id ?? null)
        || (episode.splitScriptText != null && typeof episode.splitScriptText !== 'string')
        || (episode.extractedDialogueText != null && typeof episode.extractedDialogueText !== 'string')
        || (episode.contactPerson !== undefined && typeof episode.contactPerson !== 'string')
        || (episode.splitEpisodeNumber != null && (!Number.isSafeInteger(episode.splitEpisodeNumber) || episode.splitEpisodeNumber < 1))
        || !Array.isArray(episode.shots) || !Array.isArray(episode.characters)
        || episode.characters.some((character: unknown) => typeof character !== 'string' && (
          !object(character)
          || typeof character.name !== 'string'
          || (character.isEnsemble !== undefined && typeof character.isEnsemble !== 'boolean')
          || (character.appearanceDescription !== undefined && typeof character.appearanceDescription !== 'string')
          || (character.voiceDescription !== undefined && typeof character.voiceDescription !== 'string')
        ))
        || !Array.isArray(episode.scenes)) throw new Error()
      ids.add(episode.id)
      const shotIds = new Set<string>()
      for (const shot of episode.shots) {
        if (!object(shot) || typeof shot.id !== 'string' || !shot.id || shotIds.has(shot.id)
          || (typeof shot.text !== 'string' && !object(shot.document)) || !Array.isArray(shot.characters)
          || shot.characters.some((character: unknown) => !object(character) || typeof character.name !== 'string')
          || !Array.isArray(shot.scenes) || shot.scenes.some((scene: unknown) => !object(scene) || typeof scene.name !== 'string')) throw new Error()
        shotIds.add(shot.id)
      }
    }
    return value as unknown as GroupFile
  } catch {
    throw new Error(`文件损坏或格式不受支持：${path}`)
  }
}

export function assembleDataFiles(files: Map<string, DataFile>, ui: Pick<AppState, 'activeEpisodeId' | 'shotViewMode' | 'singleExpandedShotId' | 'lastSavedAt'>): AppState {
  const settings = files.get('settings.json')
  if (settings?.kind !== 'settings' || !files.has('ungrouped.json')) throw new Error('缺少 settings.json 或 ungrouped.json')
  const groups: EpisodeGroup[] = []
  const episodes: Episode[] = []
  const ids = new Set<string>()
  const legacyCommentFiles = { settings: settings.appVersion < SLASH_COMMENT_VERSION, groups: new Set<string>(), episodes: new Set<string>() }
  for (const file of files.values()) {
    if (file.kind !== 'group') continue
    if (file.group) {
      const { promptProfileSlot, ...group } = file.group
      const profile = settings.globalConfig.prompt.profiles.find((profile) => profile.id === group.promptProfileId)
        ?? settings.globalConfig.prompt.profiles[promptProfileSlot]
        ?? activePromptProfile(settings.globalConfig)
      groups.push({ ...group, promptProfileId: profile.id })
      if (file.appVersion < SLASH_COMMENT_VERSION) legacyCommentFiles.groups.add(group.id)
    }
    for (const episode of file.episodes) {
      // A migrated project can coexist with the legacy file until the next successful upload.
      if (!file.group && files.has(groupFilePath(LEGACY_EPISODE_PROJECT_PREFIX + episode.id))) continue
      if (ids.has(episode.id)) throw new Error(`单集同时出现在多个分组：${episode.title}（${episode.id}）`)
      ids.add(episode.id)
      episodes.push(restoreEpisode(episode))
      if (file.appVersion < SLASH_COMMENT_VERSION) legacyCommentFiles.episodes.add(episode.id)
    }
  }
  return normalizeAppState({ ...ui, version: APP_VERSION, globalConfig: settings.globalConfig, pointInvoices: settings.pointInvoices, episodeGroups: groups, episodes }, settings.globalConfig, legacyCommentFiles)
}

export function mergeDownloadedFiles(local: AppState, downloaded: Map<string, DataFile>) {
  // Keeping the local-only files also preserves their profile slots when settings change.
  const files = buildDataFiles(local)
  for (const [path, file] of downloaded) {
    if (file.kind === 'settings') {
      const globalConfig = cloneGlobalConfig(file.globalConfig)
      if (globalConfig.dataCollection.contactPersonOptions === undefined) {
        globalConfig.dataCollection.contactPersonOptions = local.globalConfig.dataCollection.contactPersonOptions.map((option) => ({ ...option }))
      }
      globalConfig.appearance ??= { shotColors: { ...local.globalConfig.appearance.shotColors } }
      // An old remote file without presets borrows presets already using the local syntax.
      const appVersion = globalConfig.shotPresets === undefined ? APP_VERSION : file.appVersion
      globalConfig.shotPresets ??= local.globalConfig.shotPresets.map(preset => ({ ...preset }))
      globalConfig.shotCameraPresets ??= local.globalConfig.shotCameraPresets
      files.set(path, { ...file, appVersion, globalConfig })
    } else {
      files.set(path, file)
    }
  }
  return assembleDataFiles(files, local)
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`
  }
  return JSON.stringify(value)
}
