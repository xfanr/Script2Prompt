import { projectDocument, shotDocumentSchema, type DocumentOptions, type EditorProjection } from './shotDocument'
import { canonicalJson } from './dataFiles'
import { migrateLegacyFirstFrame } from './firstFrame'
import { isShotDurationLimit } from './precisionTiming'
import { normalizeShotInlineBlocks } from './shotBlocks'
import { normalizeTimingSegments } from './timing'
import { SHOT_CAMERA_GROUPS } from './types'

export const SHOT_CLIPBOARD_VERSION = 3

export function shotClipboardOptions({ durationLimitSeconds, timingBlocks }: DocumentOptions): DocumentOptions {
  return { durationLimitSeconds, timingBlocks }
}

export type ShotClipboardData = EditorProjection & (
  { format: 'script2prompt/shot-fragment' }
  | { format: 'script2prompt/shot-detail'; options: DocumentOptions }
) & { version: typeof SHOT_CLIPBOARD_VERSION }

export function readShotClipboard(text: string, report?: (message: string) => void): ShotClipboardData | 'invalid' | 'unsupported' | undefined {
  if (!text.trimStart().startsWith('{')) return
  let value
  try { value = JSON.parse(text) }
  catch { return /"format"\s*:\s*"script2prompt(?:-fragment)?"/.test(text) ? 'invalid' : undefined }
  if (value?.format === 'script2prompt' || value?.format === 'script2prompt-fragment') {
    if (value.version !== 4) return 'unsupported'
    const parsed = shotDocumentSchema.safeParse(value)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      report?.((issue.path.join('.') || '分镜源码') + ' 的格式或字段值无效')
      return 'invalid'
    }
    try {
      const { options, ...content } = projectDocument(parsed.data)
      return options
        ? { ...content, format: 'script2prompt/shot-detail', version: SHOT_CLIPBOARD_VERSION, options }
        : { ...content, format: 'script2prompt/shot-fragment', version: SHOT_CLIPBOARD_VERSION }
    } catch (error) {
      if (error instanceof Error) report?.(error.message)
      return 'invalid'
    }
  }
  if (value?.format !== 'script2prompt/shot-fragment' && value?.format !== 'script2prompt/shot-detail') return
  if (value.version !== 1 && value.version !== 2 && value.version !== SHOT_CLIPBOARD_VERSION) return 'unsupported'
  const { text: body, inlineBlocks, precisionTiming, timing, options } = value
  if (typeof body !== 'string' || body.includes('\r') || !Array.isArray(inlineBlocks)
    || !Array.isArray(precisionTiming) || !Array.isArray(timing)) return 'invalid'
  // Importing clipboard JSON must not silently strip a block or its settings.
  if (canonicalJson(normalizeShotInlineBlocks(inlineBlocks, body)) !== canonicalJson(inlineBlocks)) return 'invalid'
  const cameraKeys = new Set<string>([...SHOT_CAMERA_GROUPS.map(group => group.key), 'text'])
  const positions = new Set<number>()
  for (const block of precisionTiming) {
    if (!block || !Number.isInteger(block.lineStart) || block.lineStart < 0 || block.lineStart > body.length
      || (block.lineStart > 0 && body[block.lineStart - 1] !== '\n') || positions.has(block.lineStart)
      || (block.hidden !== undefined && block.hidden !== true)
      || (block.firstFrame !== undefined && (value.version === 1 || block.firstFrame !== true || block.lineStart !== 0 || block.hidden))
      || (block.keepOnEmpty !== undefined && block.keepOnEmpty !== true)
      || (block.tenths !== undefined && (!Number.isSafeInteger(block.tenths) || block.tenths < 0))
      || (block.camera !== undefined && (!block.camera || typeof block.camera !== 'object'
        || Object.entries(block.camera).some(([key, part]) => !cameraKeys.has(key) || typeof part !== 'string')))
      || Object.keys(block).some(key => !['lineStart', 'hidden', 'firstFrame', 'keepOnEmpty', 'tenths', 'camera'].includes(key))) return 'invalid'
    positions.add(block.lineStart)
  }
  let end = 0
  for (const entry of timing) {
    if (!entry || !Number.isInteger(entry.from) || !Number.isInteger(entry.to) || entry.from < end
      || entry.to <= entry.from || entry.to > body.length
      || canonicalJson(normalizeTimingSegments([entry.config])[0]) !== canonicalJson(entry.config)
      || typeof entry.config?.sourceText !== 'string') return 'invalid'
    end = entry.to
  }
  precisionTiming.sort((a, b) => a.lineStart - b.lineStart)
  const content: EditorProjection = { text: body, inlineBlocks, precisionTiming, timing }
  if (value.format === 'script2prompt/shot-fragment') return { ...content, format: value.format, version: SHOT_CLIPBOARD_VERSION }
  if (!options || ![undefined, 'pending', 'initialized'].includes(options.timingBlocks)) return 'invalid'
  if (value.version !== SHOT_CLIPBOARD_VERSION && typeof options.thirtySecondMode !== 'boolean') return 'invalid'
  const durationLimitSeconds = value.version === SHOT_CLIPBOARD_VERSION ? options.durationLimitSeconds
    : options.thirtySecondMode ? 30 : 15
  if (!isShotDurationLimit(durationLimitSeconds)) return 'invalid'
  if (value.version === 1) {
    if (typeof options.firstFrameMode !== 'boolean' || ![undefined, 'line'].includes(options.firstFrameLayout)) return 'invalid'
    const legacy = { text: body, inlineBlocks, precisionTiming, firstFrameMode: options.firstFrameMode, firstFrameLayout: options.firstFrameLayout }
    const changes = migrateLegacyFirstFrame(legacy)
    content.text = legacy.text
    content.inlineBlocks = legacy.inlineBlocks
    content.precisionTiming = legacy.precisionTiming
    if (changes) content.timing = content.timing.flatMap(entry => {
      const from = changes.mapPos(entry.from, 1)
      const to = changes.mapPos(entry.to, -1)
      return from < to ? [{ ...entry, from, to }] : []
    })
  }
  return { ...content, format: value.format, version: SHOT_CLIPBOARD_VERSION,
    options: shotClipboardOptions({ durationLimitSeconds, timingBlocks: options.timingBlocks }) }
}
