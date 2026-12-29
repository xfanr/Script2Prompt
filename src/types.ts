import type { ShotDocument } from './shotDocument'
import type { ShotColors } from './shotAppearance'

export type CompletionStatus = 'incomplete' | 'complete'
export type ShotViewMode = 'expanded' | 'single-expanded'
export type SceneTime = '白天' | '深夜'
export type SceneSpace = '室内' | '室外' | '无'
export const DIALOGUE_SPEECH_RATES = { 'very-slow': 4, slow: 5, medium: 6, fast: 7, 'very-fast': 8 } as const
export type DialogueSpeechRate = keyof typeof DIALOGUE_SPEECH_RATES
export const DIALOGUE_SPEECH_RATE_LABELS: Record<DialogueSpeechRate, string> = {
  'very-slow': '极慢', slow: '缓慢', medium: '正常', fast: '快速', 'very-fast': '极快',
}
export const DIALOGUE_TONE_GROUPS = [
  { label: '情绪体验', options: ['开心', '兴奋', '惊讶', '尴尬', '担忧', '紧张', '失望', '挫败', '内疚', '厌恶', '害怕', '悲伤', '愤怒', '惊慌', '痛苦', '绝望'] },
  { label: '身心状态', options: ['自信', '好奇', '若有所思', '困惑', '无聊', '疲惫', '虚弱'] },
  { label: '语气态度', options: ['安抚', '同情', '严肃', '命令式', '急切', '恳求', '冷漠', '讽刺'] },
] as const
export type DialogueTonePreset = typeof DIALOGUE_TONE_GROUPS[number]['options'][number]
export type ReferenceMode = 'basic' | 'detailed'

export interface DurationRange {
  min: number
  max: number
}

export interface DialogueReplacementRule {
  id: string
  forbidden: string
  replacement: string
}

export interface ReviewNotePrefixOption {
  id: string
  category: string
  label: string
}

export interface ContactPersonOption {
  id: string
  label: string
}

export interface PromptProfile {
  id: string
  name: string
  basePrefix: string
  baseSuffix: string
  sceneRolePrefix: string
  sceneRoleSuffix: string
  shotPrefix: string
}

export interface PromptConfig {
  activeProfileId: string
  profiles: PromptProfile[]
  ensembleAppearanceTemplates: EnsembleAppearanceTemplate[]
  activeEnsembleAppearanceTemplateId: string
  // 全局默认值，项目可单独设置。
  referenceMode: ReferenceMode
  colorGrading: boolean
  filter: boolean
}

export interface ImagePreset { id:string; name:string; content:string }

export interface EnsembleAppearanceTemplate {
  id: string
  name: string
  content: string
}

export interface DataCollectionConfig {
  recommendedDurationRange: DurationRange
  defaultPointCost: number
  reviewNotePrefixOptions: ReviewNotePrefixOption[]
  contactPersonOptions: ContactPersonOption[]
}

export interface DialogueExtractionConfig {
  replacementRules: DialogueReplacementRule[]
}

export interface ShotPreset {
  id: string
  title: string
  content: ShotDocument
}

export interface GlobalConfig {
  prompt: PromptConfig
  dataCollection: DataCollectionConfig
  dialogueExtraction: DialogueExtractionConfig
  appearance: { shotColors: ShotColors; shotKeywords: string }
  imagePresets: ImagePreset[]
  shotPresets: ShotPreset[]
  shotCameraPresets: ShotCameraPreset[]
}

export interface SceneConfig {
  id: string
  name: string
  time: SceneTime
  space: SceneSpace
  statusText?: string
}

export interface SceneAsset {
  name: string
  time: SceneTime
  space: SceneSpace
  // Undefined keeps the legacy availability. Explicit numbers belong to the owning episode.
  availableUnits?: number[]
}

export interface CharacterAsset {
  id: string
  outfits: CharacterOutfit[]
  name: string
  note: string
  isEnsemble: boolean
  isMain: boolean
  isNarrator?: boolean
  // Legacy roles are initialized in their owning episode context on first use.
  availableUnits: CharacterUnit[] | null
  appearanceDescription: string
  appearanceDescriptionEnabled: boolean
  voiceDescription: string
  voiceDescriptionEnabled: boolean
}

export interface CharacterUnit {
  episodeId: string
  unitNumber: number
}

export interface CharacterOutfit {
  id: string
  note: string
  appearanceDescription: string
  appearanceDescriptionEnabled: boolean
  units: CharacterUnit[]
}

export interface CharacterConfig {
  includeAppearance?: boolean
  outfitId?: string | null
  voiceOnly?: boolean
  characterId: string | null
  id: string
  name: string
  includeVoice: boolean
  includeState: boolean
  statusText?: string
}

export interface DetectedCharacter {
  name: string
  includeVoice: boolean
}

export interface PendingDetection {
  id: string
  detected: DetectedCharacter[]
  currentNames: string[]
  mergeNames: string[]
  replaceNames: string[]
  voiceSuggestions: string[]
}


export interface AutoSyncNotice {
  id: string
  message: string
}

export interface PromptReview {
  rating: number
  drawCount: number
  notePrefix: string
  note: string
}

export interface EpisodeProductionData {
  pointUsage: number
  pointCost: number
  productionDate: string
}

export interface PointEpisodeReference {
  episodeId: string
  episodeTitle: string
  groupTitle: string
}

export interface PointUsageRecord {
  id: string
  date: string
  points: number
  episodes: PointEpisodeReference[]
}

export interface PointInvoice {
  id: string
  reimbursed: boolean
  number: string
  rechargeDate: string
  producer: string
  toolType: string
  amount: number
  initialPoints: number
  receivedPoints: number
  usages: PointUsageRecord[]
}

export interface DialogueTimingSegment {
  translationId?: string
  englishText?: string
  id: string
  kind: 'dialogue'
  sourceText: string
  speechRate: DialogueSpeechRate
  toneText?: string
  tonePresets?: DialogueTonePreset[]
  voiceCharacterId?: string
  durationTenths?: number
}

export interface ActionTimingSegment {
  id: string
  kind: 'action'
  sourceText: string
  shotCount: number
  secondsPerShot: number
}

export type ShotTimingSegment = DialogueTimingSegment | ActionTimingSegment

export type ShotInlineBlock = { from: number; to: number } & (
  { kind: 'action' } | { kind: 'dialogue'; speechRate: DialogueSpeechRate } | { kind: 'reference'; showPrefix?: false } | { kind: 'preset-timing' }
)

export const SHOT_CAMERA_GROUPS = [
  { key: 'scale', label: '景别', options: ['特写', '近景', '中景', '全景', '远景'] },
  { key: 'composition', label: '构图', options: ['过肩镜头', '前景遮挡', '窥探视角'] },
  { key: 'angle', label: '角度', options: ['低角度仰拍', '仰拍', '正面', '侧面', '背面', '俯拍', '鸟瞰'] },
  { key: 'movement', label: '运镜', options: ['镜头静止', '跟随拍摄', '焦点转移', '镜头摇摄', '快速摇摄', '缓慢推进', '缓慢拉远', '低角度环绕', '盘旋抬升'] },
] as const

export type ShotCameraField = typeof SHOT_CAMERA_GROUPS[number]['key']
export type ShotCameraSettings = Partial<Record<ShotCameraField | 'text', string>>

export interface ShotCameraPreset {
  id: string
  name: string
  camera: ShotCameraSettings
}

export interface ShotTimeBlock {
  lineStart: number
  firstFrame?: true
  hidden?: true
  keepOnEmpty?: true
  /** Extra action time carried over from a legacy time block. */
  tenths?: number
  camera?: ShotCameraSettings
}

export interface ShotMaterials {
  referenceShotNumber: number | null
  referenceEpisodeId: string | null
  scenes: SceneConfig[]
  usePositionReference: boolean
  useReverseAngle: boolean
  characters: CharacterConfig[]
}

export const SHOT_DURATION_LIMITS = [30, 15] as const
export type ShotDurationLimit = typeof SHOT_DURATION_LIMITS[number]
export const DEFAULT_SHOT_DURATION_LIMIT: ShotDurationLimit = 30

export interface ShotDetail extends ShotMaterials {
  content: ShotDocument
  durationLimitSeconds: ShotDurationLimit
  showOutputSeconds?: boolean
}

export interface ShotDetailVersion {
  id: string
  /** The selected version uses the detail fields on the shot itself. */
  detail: ShotDetail | null
}

export interface Shot extends ShotDetail {
  unitId?: string | null
  id: string
  detailVersions: ShotDetailVersion[]
  remark: string
  unitNumber: number
  status: CompletionStatus
  review: PromptReview
  pendingDetection: PendingDetection | null
  autoSyncNotice: AutoSyncNotice | null
  undoCharacters: CharacterConfig[] | null
}

export interface GroupResults {
  playCount: number
  commission: number
  received: boolean
}

export interface EpisodeGroup {
  dreamina?: import('./canvasProject').CanvasProject
  dialogueLanguage: 'zh' | 'en'
  translations: Record<string, string>
  outputReplacementRules: DialogueReplacementRule[]
  preparation: ScriptPreparation | null
  confirmedMaterialReferences: string[]
  characters: CharacterAsset[] | null
  id: string
  title: string
  fullName: string
  starred: boolean
  archived: boolean
  promptProfileId: string
  results: GroupResults
  colorGrading: boolean
  filter: boolean
  referenceMode: ReferenceMode
}

export interface Episode {
  units: EpisodeUnit[]
  preparation: ScriptPreparation | null
  showPreviousEpisodeUnit: boolean
  showNextEpisodeUnit: boolean
  confirmedMaterialReferences: string[]
  id: string
  title: string
  groupId: string | null
  starred: boolean
  characters: CharacterAsset[]
  contactPerson: string
  splitEpisodeNumber: number | null
  scenes: SceneAsset[]
  props: string[]
  productionData: EpisodeProductionData
  scriptText: string
  splitScriptText: string | null
  englishDialogueOutput?: { source: string; text: string }
  extractedDialogueText: string | null
  shots: Shot[]
}

export interface UnitCharacter {
  characterId: string
  voiceOnly: boolean
  outfitId: string | null
  sourceNames: string[]
}

export interface DialogueLink { id: string; speaker: string; text: string }

export interface EpisodeUnit {
  dialogueLinks?: DialogueLink[]
  id: string
  unitNumber: number
  initialNumber: string
  sourceHeading: string
  scriptText: string
  scenes: SceneAsset[]
  defaultSceneKey: string | null
  initialDefaultScene?: SceneAsset | null
  characters: UnitCharacter[]
}

export interface PreparedUnit extends EpisodeUnit {
  extraTranslations?: string[]
  shots: Shot[]
  issues: string[]
}

export interface PreparedEpisode {
  id: string
  episodeId: string
  number: number
  scriptText: string
  action: 'new' | 'update' | 'skip'
  existing: boolean
  scenes?: SceneAsset[]
  units: PreparedUnit[]
  issues: string[]
}

export interface ScriptPreparation {
  sourceText: string
  /** 以交界处较小的集号记录手动选择，未指定时按场景判断。 */
  linkOverrides?: Record<number, 'previous' | 'next' | 'none'>
  episodes: PreparedEpisode[]
  characters: CharacterAsset[]
  aliases: { name: string; targetId: string | null }[]
  materialView: 'character' | 'english' | 'shots'
  selectedUnitId: string | null
  selectedCharacterId: string | null
}

export interface AppState {
  version: number
  shotViewMode: ShotViewMode
  singleExpandedShotId: string | null
  globalConfig: GlobalConfig
  pointInvoices: PointInvoice[]
  episodeGroups: EpisodeGroup[]
  episodes: Episode[]
  activeEpisodeId: string
  lastSavedAt: string | null
}

export interface ExportPayload {
  version: number
  exportedAt: string
  episode?: Episode
  episodes?: Episode[]
  episodeGroups?: EpisodeGroup[]
  globalConfigSnapshot: GlobalConfig
  pointInvoices?: PointInvoice[]
}
