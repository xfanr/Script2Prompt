import type { ShotColors } from './shotAppearance'

export type CompletionStatus = 'incomplete' | 'complete'
export type ShotViewMode = 'expanded' | 'single-expanded'
export type SceneTime = '白天' | '深夜'
export type SceneSpace = '室内' | '室外' | '无'
export type DialogueSpeechRate = 'slow' | 'medium' | 'fast'
export type ActionTimingMode = 'sync' | 'async'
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
  content: string
  showOnHome: boolean
}

export interface GlobalConfig {
  prompt: PromptConfig
  dataCollection: DataCollectionConfig
  dialogueExtraction: DialogueExtractionConfig
  appearance: { shotColors: ShotColors }
  shotPresets: ShotPreset[]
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
  id: string
  kind: 'dialogue'
  sourceText: string
  speechRate: DialogueSpeechRate
}

export interface ActionTimingSegment {
  id: string
  kind: 'action'
  sourceText: string
  mode: ActionTimingMode
  shotCount: number
  secondsPerShot: number
}

export type ShotTimingSegment = DialogueTimingSegment | ActionTimingSegment

export type ShotInlineBlock = { from: number; to: number } & (
  { kind: 'dialogue'; speechRate: DialogueSpeechRate } | { kind: 'reference'; showPrefix?: false }
)

export interface ShotTimeBlock {
  /** Null anchors the time block to the first frame. */
  lineStart: number | null
  tenths: number
}

export interface Shot {
  unitId?: string | null
  id: string
  text: string
  remark: string
  thirtySecondMode: boolean
  unitNumber: number
  referenceShotNumber: number | null
  referenceEpisodeId: string | null
  connectPrevious: boolean
  connectPreviousCount: number
  connectNext: boolean
  connectNextCount: number
  scenes: SceneConfig[]
  usePositionReference: boolean
  useReverseAngle: boolean
  firstFrameMode: boolean
  characters: CharacterConfig[]
  timingSegments: ShotTimingSegment[]
  inlineBlocks?: ShotInlineBlock[]
  precisionTiming?: ShotTimeBlock[]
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
  extractedDialogueText: string | null
  shots: Shot[]
}

export interface UnitCharacter {
  characterId: string
  voiceOnly: boolean
  outfitId: string | null
  sourceNames: string[]
}

export interface EpisodeUnit {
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
  episodes: PreparedEpisode[]
  characters: CharacterAsset[]
  aliases: { name: string; targetId: string | null }[]
  materialView: 'character' | 'shots'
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
