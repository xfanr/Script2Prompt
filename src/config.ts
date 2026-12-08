import { normalizeDialogueReplacementRules } from './dialogue'
import { createId, createReviewNotePrefixOption, DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE, normalizeReviewNotePrefixOptions, SLASH_COMMENT_VERSION } from './defaults'
import { mergeContactPersonOptions } from './episodeContacts'
import { migrateBracketComments } from './firstFrame'
import { migrateTimingBlocks, normalizeShotTimeSettings } from './precisionTiming'
import { normalizeShotColors } from './shotAppearance'
import { normalizeTimingSegments, resolveTimingSegments } from './timing'
import { editDialogueNotes } from './dialogueNotes'
import { SHOT_CAMERA_GROUPS, type ContactPersonOption, type DialogueReplacementRule, type EnsembleAppearanceTemplate, type GlobalConfig, type PromptProfile, type ReferenceMode, type ReviewNotePrefixOption, type ShotCameraPreset, type ShotCameraSettings, type ShotPreset } from './types'

const RUNTIME_CONFIG_SCHEMA_VERSION = 1
const RUNTIME_CONFIG_CACHE_KEY = 'script2prompt.runtimeDefaultConfig.v1'
const DEFAULT_SHOT_CAMERA_PRESETS: ShotCameraPreset[] = [
  { id: 'camera-over-shoulder', name: '对话过肩', camera: { scale: '中景', composition: '过肩镜头', movement: '镜头静止', text: '前景肩部虚化，焦点落在说话者脸上。' } },
  { id: 'camera-follow-entry', name: '跟随入场', camera: { scale: '中景', composition: '单人构图', angle: '背面', movement: '跟随拍摄', text: '从人物身后跟入，人物停步时镜头随之停下。' } },
  { id: 'camera-push-in', name: '压迫逼近', camera: { scale: '近景', composition: '单人构图', angle: '低角度仰拍', movement: '缓慢推进', text: '随人物说出关键一句逐步收紧画面。' } },
  { id: 'camera-foreground', name: '隔物窥视', camera: { scale: '中景', composition: '前景遮挡', movement: '焦点转移', text: '焦点先落在前景遮挡物上，再转到遮挡后的人物。' } },
  { id: 'camera-pull-back', name: '拉远收尾', camera: { scale: '全景', composition: '单人构图', angle: '正面', movement: '缓慢拉远', text: '从人物身上拉开，逐渐露出周围空间。' } },
]

type UnknownRecord = Record<string, unknown>

type LegacyGlobalConfig = {
  baseSetting?: unknown
  baseSettingSuffix?: unknown
  sceneRoleSuffix?: unknown
  recommendedDurationRange?: unknown
  defaultPointCost?: unknown
  dialogueReplacementRules?: unknown
  reviewNotePrefixOptions?: unknown
}

export function cloneGlobalConfig(config: GlobalConfig): GlobalConfig {
  return JSON.parse(JSON.stringify(config)) as GlobalConfig
}

export function normalizeReferenceMode(value: unknown): ReferenceMode {
  return value === 'basic' || value === 'detailed'
    ? value
    : 'detailed'
}

export function activePromptProfile(config: GlobalConfig, profileId = config.prompt.activeProfileId): PromptProfile {
  return config.prompt.profiles.find((profile) => profile.id === profileId)
    ?? config.prompt.profiles.find((profile) => profile.id === config.prompt.activeProfileId)
    ?? config.prompt.profiles[0]
}

export function activeEnsembleAppearanceTemplate(config: GlobalConfig): EnsembleAppearanceTemplate {
  return config.prompt.ensembleAppearanceTemplates.find((template) => template.id === config.prompt.activeEnsembleAppearanceTemplateId)!
}

export async function loadInitialGlobalConfig(): Promise<GlobalConfig> {
  return loadRuntimeDefaultConfig()
}

export function normalizeGlobalConfig(value: unknown, legacyComments = false): GlobalConfig | null {
  if (!isRecord(value) || !isRecord(value.prompt) || !isRecord(value.dataCollection) || !isRecord(value.dialogueExtraction)) {
    return null
  }

  const profiles = normalizePromptProfiles(value.prompt.profiles)

  if (!profiles) {
    return null
  }

  const activeProfileId = normalizedRequiredString(value.prompt.activeProfileId)

  if (!activeProfileId || !profiles.some((profile) => profile.id === activeProfileId)) {
    return null
  }

  const templates: EnsembleAppearanceTemplate[] = []
  if (value.prompt.ensembleAppearanceTemplates === undefined) {
    templates.push({
      id: 'ensemble-template-default',
      name: '默认模板',
      content: typeof value.prompt.ensembleAppearanceTemplate === 'string' ? value.prompt.ensembleAppearanceTemplate : DEFAULT_ENSEMBLE_APPEARANCE_TEMPLATE,
    })
  } else {
    if (!Array.isArray(value.prompt.ensembleAppearanceTemplates) || !value.prompt.ensembleAppearanceTemplates.length) return null
    for (const item of value.prompt.ensembleAppearanceTemplates) {
      if (!isRecord(item)) return null
      const id = normalizedRequiredString(item.id)
      const name = normalizedRequiredString(item.name)
      if (!id || !name || typeof item.content !== 'string') return null
      templates.push({ id, name, content: item.content })
    }
    if (new Set(templates.map((template) => template.id)).size !== templates.length
      || new Set(templates.map((template) => template.name)).size !== templates.length) return null
  }
  const requestedTemplateId = value.prompt.activeEnsembleAppearanceTemplateId
  const activeTemplateId = templates.find((template) => template.id === requestedTemplateId)?.id ?? templates[0].id

  const durationRange = normalizeDurationRange(value.dataCollection.recommendedDurationRange)
  const defaultPointCost = value.dataCollection.defaultPointCost
  const reviewNotePrefixOptions = normalizeReviewOptions(value.dataCollection.reviewNotePrefixOptions)
  const contactPersonOptions = normalizeContactOptions(value.dataCollection.contactPersonOptions)
  const replacementRules = normalizeDialogueRules(value.dialogueExtraction.replacementRules)
  const shotPresets = normalizeShotPresets(value.shotPresets, legacyComments)
  const shotCameraPresets = normalizeShotCameraPresets(value.shotCameraPresets)

  if (
    !durationRange
    || typeof defaultPointCost !== 'number'
    || !Number.isFinite(defaultPointCost)
    || defaultPointCost < 0
    || !reviewNotePrefixOptions
    || !contactPersonOptions
    || !replacementRules
    || !shotPresets
    || !shotCameraPresets
  ) {
    return null
  }

  return {
    prompt: {
      activeProfileId,
      profiles,
      ensembleAppearanceTemplates: templates,
      activeEnsembleAppearanceTemplateId: activeTemplateId,
      referenceMode: normalizeReferenceMode(value.prompt.referenceMode),
      colorGrading: value.prompt.colorGrading === true,
      filter: value.prompt.filter === true,
    },
    dataCollection: {
      recommendedDurationRange: durationRange,
      defaultPointCost: Number(defaultPointCost.toFixed(4)),
      reviewNotePrefixOptions,
      contactPersonOptions,
    },
    dialogueExtraction: {
      replacementRules,
    },
    appearance: {
      shotColors: normalizeShotColors(isRecord(value.appearance) ? value.appearance.shotColors : undefined),
    },
    shotPresets,
    shotCameraPresets,
  }
}

export async function loadRuntimeDefaultConfig(options: { fresh?: boolean } = {}): Promise<GlobalConfig> {
  try {
    const baseUrl = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
    const response = await fetch(`${baseUrl}config/default-config.json`, {
      cache: options.fresh ? 'no-store' : 'default',
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const payload = await response.json() as UnknownRecord

    if (payload.schemaVersion !== RUNTIME_CONFIG_SCHEMA_VERSION) {
      throw new Error('unsupported schema version')
    }

    const config = normalizeGlobalConfig(payload)

    if (!config) {
      throw new Error('invalid default config')
    }

    try {
      localStorage.setItem(RUNTIME_CONFIG_CACHE_KEY, JSON.stringify({
        schemaVersion: RUNTIME_CONFIG_SCHEMA_VERSION,
        ...config,
      }))
    } catch { /* A full legacy store must not prevent startup and IndexedDB migration. */ }
    return config
  } catch (error) {
    if (!options.fresh) {
      const cached = loadCachedRuntimeConfig()

      if (cached) {
        return cached
      }
    }

    throw error
  }
}

export function normalizeGlobalConfigSnapshot(
  value: unknown,
  storedVersion: number,
  fallback: GlobalConfig,
): GlobalConfig | null {
  const normalized = normalizeGlobalConfig(value, storedVersion < SLASH_COMMENT_VERSION)

  if (normalized) {
    return normalized
  }

  if (!isRecord(value) || !hasLegacyConfigField(value)) {
    return null
  }

  return migrateLegacyGlobalConfig(value, storedVersion, fallback)
}

export function migrateLegacyGlobalConfig(
  value: unknown,
  storedVersion: number,
  fallback: GlobalConfig,
): GlobalConfig {
  const legacy = isRecord(value) ? value as LegacyGlobalConfig : {}
  const fallbackProfile = activePromptProfile(fallback)
  const profileId = createId('prompt-profile')
  const legacyProfile = {
    id: profileId,
    name: '方案 1',
    basePrefix: stringValue(legacy.baseSetting, fallbackProfile.basePrefix),
    baseSuffix: stringValue(legacy.baseSettingSuffix, fallbackProfile.baseSuffix),
    sceneRolePrefix: '',
    sceneRoleSuffix: stringValue(legacy.sceneRoleSuffix, fallbackProfile.sceneRoleSuffix),
    shotPrefix: '',
  }
  const legacyRange = isRecord(legacy.recommendedDurationRange) ? legacy.recommendedDurationRange : {}
  const min = finiteNumber(legacyRange.min, fallback.dataCollection.recommendedDurationRange.min)
  const max = finiteNumber(legacyRange.max, fallback.dataCollection.recommendedDurationRange.max)
  const defaultPointCost = finiteNumber(legacy.defaultPointCost, fallback.dataCollection.defaultPointCost)
  const dialogueRules = Array.isArray(legacy.dialogueReplacementRules)
    ? normalizeDialogueReplacementRules(legacy.dialogueReplacementRules)
    : cloneGlobalConfig(fallback).dialogueExtraction.replacementRules
  const reviewOptions = Array.isArray(legacy.reviewNotePrefixOptions)
    ? normalizeReviewNotePrefixOptions(legacy.reviewNotePrefixOptions)
    : cloneGlobalConfig(fallback).dataCollection.reviewNotePrefixOptions

  if (storedVersion < 2) {
    insertReviewOption(reviewOptions, '模型失误', '渲染定位图', '动作')
    insertReviewOption(reviewOptions, '抽卡失误', '内容过多', '引用错乱')
  }

  return {
    prompt: {
      activeProfileId: profileId,
      profiles: [legacyProfile],
      ensembleAppearanceTemplates: cloneGlobalConfig(fallback).prompt.ensembleAppearanceTemplates,
      activeEnsembleAppearanceTemplateId: fallback.prompt.activeEnsembleAppearanceTemplateId,
      referenceMode: 'detailed',
      colorGrading: false,
      filter: false,
    },
    dataCollection: {
      recommendedDurationRange: {
        min: Math.min(min, max),
        max: Math.max(min, max),
      },
      defaultPointCost: Math.max(0, Number(defaultPointCost.toFixed(4))),
      reviewNotePrefixOptions: reviewOptions,
      contactPersonOptions: cloneGlobalConfig(fallback).dataCollection.contactPersonOptions,
    },
    dialogueExtraction: {
      replacementRules: dialogueRules,
    },
    appearance: { shotColors: { ...fallback.appearance.shotColors } },
    shotPresets: fallback.shotPresets.map(preset => ({ ...preset })),
    shotCameraPresets: cloneGlobalConfig(fallback).shotCameraPresets,
  }
}

export function mergeGlobalConfigs(current: GlobalConfig, imported: GlobalConfig): GlobalConfig {
  const result = cloneGlobalConfig(current)

  imported.prompt.profiles.forEach((profile) => {
    if (!result.prompt.profiles.some((existing) => existing.id === profile.id || existing.name === profile.name)) {
      result.prompt.profiles.push({ ...profile })
    }
  })
  imported.prompt.ensembleAppearanceTemplates.forEach((template) => {
    if (!result.prompt.ensembleAppearanceTemplates.some((existing) => existing.id === template.id || existing.name === template.name)) {
      result.prompt.ensembleAppearanceTemplates.push({ ...template })
    }
  })
  imported.shotPresets.forEach((preset) => {
    if (!result.shotPresets.some(existing => existing.id === preset.id)) result.shotPresets.push({ ...preset })
  })
  imported.shotCameraPresets.forEach((preset) => {
    if (!result.shotCameraPresets.some(existing => existing.id === preset.id || existing.name === preset.name)) {
      result.shotCameraPresets.push({ ...preset, camera: { ...preset.camera } })
    }
  })

  result.dataCollection.contactPersonOptions = mergeContactPersonOptions(
    result.dataCollection.contactPersonOptions,
    imported.dataCollection.contactPersonOptions,
  )
  result.dataCollection.reviewNotePrefixOptions = normalizeReviewNotePrefixOptions([
    ...result.dataCollection.reviewNotePrefixOptions,
    ...imported.dataCollection.reviewNotePrefixOptions,
  ])
  result.dialogueExtraction.replacementRules = normalizeDialogueReplacementRules([
    ...imported.dialogueExtraction.replacementRules,
    ...result.dialogueExtraction.replacementRules,
  ])

  return result
}

function loadCachedRuntimeConfig() {
  const raw = localStorage.getItem(RUNTIME_CONFIG_CACHE_KEY)

  if (!raw) {
    return null
  }

  try {
    const payload = JSON.parse(raw) as UnknownRecord
    return payload.schemaVersion === RUNTIME_CONFIG_SCHEMA_VERSION ? normalizeGlobalConfig(payload) : null
  } catch {
    return null
  }
}

function normalizePromptProfiles(value: unknown): PromptProfile[] | null {
  if (!Array.isArray(value) || !value.length) {
    return null
  }

  const profiles: PromptProfile[] = []

  for (const item of value) {
    if (!isRecord(item)) {
      return null
    }

    const id = normalizedRequiredString(item.id)
    const name = normalizedRequiredString(item.name)

    if (
      !id
      || !name
      || typeof item.basePrefix !== 'string'
      || typeof item.baseSuffix !== 'string'
      || typeof item.sceneRolePrefix !== 'string'
      || typeof item.sceneRoleSuffix !== 'string'
      || typeof item.shotPrefix !== 'string'
    ) {
      return null
    }

    profiles.push({
      id,
      name,
      basePrefix: item.basePrefix,
      baseSuffix: item.baseSuffix,
      sceneRolePrefix: item.sceneRolePrefix,
      sceneRoleSuffix: item.sceneRoleSuffix,
      shotPrefix: item.shotPrefix,
    })
  }

  const ids = new Set(profiles.map((profile) => profile.id))
  const names = new Set(profiles.map((profile) => profile.name))
  return ids.size === profiles.length && names.size === profiles.length ? profiles : null
}

function normalizeDurationRange(value: unknown) {
  if (!isRecord(value)) {
    return null
  }

  const min = value.min
  const max = value.max

  if (
    typeof min !== 'number'
    || typeof max !== 'number'
    || !Number.isFinite(min)
    || !Number.isFinite(max)
    || min < 3
    || max > 25
    || min > max
  ) {
    return null
  }

  return { min, max }
}

function normalizeReviewOptions(value: unknown): ReviewNotePrefixOption[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const options: ReviewNotePrefixOption[] = []

  for (const item of value) {
    if (!isRecord(item)) {
      return null
    }

    const id = normalizedRequiredString(item.id)
    const category = normalizedRequiredString(item.category)
    const label = normalizedRequiredString(item.label)

    if (!id || !category || !label) {
      return null
    }

    options.push({ id, category, label })
  }

  const ids = new Set(options.map((option) => option.id))
  const paths = new Set(options.map((option) => `${option.category}→${option.label}`))
  return ids.size === options.length && paths.size === options.length ? options : null
}

function normalizeContactOptions(value: unknown): ContactPersonOption[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null
  const options: ContactPersonOption[] = []
  for (const item of value) {
    if (!isRecord(item)) return null
    const id = normalizedRequiredString(item.id)
    const label = normalizedRequiredString(item.label)
    if (!id || !label) return null
    options.push({ id, label })
  }
  return new Set(options.map((option) => option.id)).size === options.length
    && new Set(options.map((option) => option.label)).size === options.length ? options : null
}

function normalizeShotPresets(value: unknown, legacyComments: boolean): ShotPreset[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value)) return null

  const presets: ShotPreset[] = []
  for (const item of value) {
    if (!isRecord(item)) return null
    const id = normalizedRequiredString(item.id)
    const title = normalizedRequiredString(item.title)
    if (!id || !title || typeof item.content !== 'string' || !item.content.trim()) return null
    const text = item.content.replace(/\r\n?/g, '\n')
    const content = legacyComments ? migrateBracketComments(text) : text
    const source = { text: content, firstFrameMode: false, timingDisplay: 'precise' as const,
      timingBlocks: item.timingBlocks === 'initialized' ? 'initialized' as const : undefined }
    const timing = { ...source, ...normalizeShotTimeSettings(source, item.precisionTiming) }
    migrateTimingBlocks(timing)
    const { precisionTiming } = timing
    const timingSegments = normalizeTimingSegments(item.timingSegments)
    const notes = editDialogueNotes({ text: content, precisionTiming, timingSegments }, [],
      resolveTimingSegments(content, [], timingSegments), segment => segment.dialogueNotes)
    const durations = notes?.precisionTiming ?? precisionTiming
    const settings = notes?.timingSegments ?? timingSegments
    presets.push({ id, title, content: notes?.text ?? content, timingBlocks: 'initialized',
      ...(durations?.length ? { precisionTiming: durations } : {}),
      ...(settings.length ? { timingSegments: settings } : {}),
    })
  }
  return new Set(presets.map(preset => preset.id)).size === presets.length ? presets : null
}

function normalizeShotCameraPresets(value: unknown): ShotCameraPreset[] | null {
  if (value === undefined) return DEFAULT_SHOT_CAMERA_PRESETS.map(preset => ({ ...preset, camera: { ...preset.camera } }))
  if (!Array.isArray(value)) return null

  const presets: ShotCameraPreset[] = []
  for (const item of value) {
    if (!isRecord(item) || !isRecord(item.camera)) return null
    const id = normalizedRequiredString(item.id)
    const name = normalizedRequiredString(item.name)
    if (!id || !name) return null
    const camera: ShotCameraSettings = {}
    for (const key of [...SHOT_CAMERA_GROUPS.map(group => group.key), 'text'] as const) {
      const field = item.camera[key]
      if (field === undefined) continue
      if (typeof field !== 'string') return null
      const text = field.trim()
      if (text) camera[key] = text
    }
    presets.push({ id, name, camera })
  }
  return new Set(presets.map(preset => preset.id)).size === presets.length
    && new Set(presets.map(preset => preset.name)).size === presets.length ? presets : null
}

function normalizeDialogueRules(value: unknown): DialogueReplacementRule[] | null {
  if (!Array.isArray(value)) {
    return null
  }

  const rules: DialogueReplacementRule[] = []

  for (const item of value) {
    if (!isRecord(item)) {
      return null
    }

    const id = normalizedRequiredString(item.id)
    const forbidden = normalizedRequiredString(item.forbidden)

    if (!id || !forbidden || typeof item.replacement !== 'string') {
      return null
    }

    rules.push({ id, forbidden, replacement: item.replacement })
  }

  const ids = new Set(rules.map((rule) => rule.id))
  const forbiddenTerms = new Set(rules.map((rule) => rule.forbidden))
  return ids.size === rules.length && forbiddenTerms.size === rules.length ? rules : null
}

function insertReviewOption(options: ReviewNotePrefixOption[], category: string, label: string, afterLabel: string) {
  if (options.some((option) => option.category === category && option.label === label)) {
    return
  }

  const anchorIndex = options.findIndex((option) => option.category === category && option.label === afterLabel)
  const insertIndex = anchorIndex >= 0 ? anchorIndex + 1 : options.length
  options.splice(insertIndex, 0, createReviewNotePrefixOption(category, label))
}

function hasLegacyConfigField(value: UnknownRecord) {
  return [
    'baseSetting',
    'baseSettingSuffix',
    'sceneRoleSuffix',
    'recommendedDurationRange',
    'defaultPointCost',
    'dialogueReplacementRules',
    'reviewNotePrefixOptions',
    'sections',
  ].some((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizedRequiredString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function stringValue(value: unknown, fallback: string) {
  return typeof value === 'string' ? value : fallback
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}
