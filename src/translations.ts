import { createId } from './defaults'
import { dialogueNodes, projectDocument, shotText, type ShotDocument } from './shotDocument'
import { shotDetails } from './shotVersions'
import { resolveTimingSegments, spokenText } from './timing'
import type { DialogueLink, Episode, ScriptPreparation } from './types'

export const languageOptions = [{ value: 'zh', label: '中文' }, { value: 'en', label: '英文' }]

export function normalizeTranslations(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string'))
}

function cue(prefix: string, body: string) {
  return { speaker: spokenText(prefix).replace(/[\s:：]/gu, ''), text: spokenText(body).replace(/\[[^\]]+]/g, '').trim() }
}

// Reserve exact matches before assigning edited lines. Equal lines consume their own occurrence.
function matchLines(lines: Omit<DialogueLink, 'id'>[], previous: DialogueLink[]) {
  const remaining = new Set(previous)
  const matches = lines.map(line => {
    const match = previous.find(old => remaining.has(old) && (!line.speaker || old.speaker === line.speaker) && old.text === line.text)
    if (match) remaining.delete(match)
    return match
  })
  return lines.map((line, i) => {
    const old = matches[i] ?? (remaining.has(previous[i]) && previous[i].speaker === line.speaker ? previous[i] : undefined)
    return { ...line, id: old?.id ?? createId('line') }
  })
}

export function linkDocuments(docs: ShotDocument[], previous: DialogueLink[], keepIds = false) {
  const pieces = docs.flatMap(doc => {
    const view = projectDocument(doc)
    return view.timing.flatMap(({ node, config, prefixStart, from }) => {
      if (node?.type !== 'dialogue') return []
      const line = cue(view.text.slice(prefixStart, from), config.sourceText)
      return line.text ? [{ node, line }] : []
    })
  })
  const links = matchLines(pieces.map(piece => piece.line), previous)
  pieces.forEach(({ node }, i) => {
    if (keepIds && node.translationId) links[i].id = node.translationId
    else node.translationId = links[i].id
  })
  return links
}

export function initializeEnglish(episodes: Episode[]) {
  for (const episode of episodes) {
    for (const shot of episode.shots) {
      const details = shotDetails(shot)
      if (details.every(d => [...dialogueNodes(d.content)].every(node => node.translationId))) continue
      const primary = linkDocuments([details[0].content], [], true)
      for (const detail of details.slice(1)) linkDocuments([detail.content], primary, true)
    }
  }
}

export function prepareLines(batch: ScriptPreparation, episodes: Episode[]) {
  const names = batch.characters.map(c => c.name)
  for (const ep of batch.episodes) {
    const existing = episodes.find(e => e.id === ep.episodeId)
    for (const unit of ep.units) {
      const lines = unit.shots.flatMap(shot => resolveTimingSegments(shotText(shot), names)
        .filter(s => s.kind === 'dialogue').map(s => cue(s.dialoguePrefix ?? '', s.sourceText)))
      const applied = existing?.units.find(u => u.id === unit.id || u.unitNumber === unit.unitNumber)
      // Draft shots copied from the workspace already carry the current identities, even after edits or moves.
      const docs = unit.shots.map(s => s.content)
      const previous = docs.some(doc => [...dialogueNodes(doc)].some(node => node.translationId))
        ? linkDocuments(docs, unit.dialogueLinks ?? [], true)
        : unit.dialogueLinks ?? applied?.dialogueLinks ?? linkDocuments(
          existing?.shots.filter(s => s.unitNumber === unit.unitNumber).map(s => shotDetails(s)[0].content) ?? [], [], true)
      unit.dialogueLinks = matchLines(lines, previous)
    }
  }
}

export function missingLines(batch: ScriptPreparation, translations: Record<string, string>) {
  return batch.episodes.filter(ep => ep.action !== 'skip').flatMap(ep => ep.units.flatMap(unit =>
    (unit.dialogueLinks ?? []).filter(line => !translations[line.id]?.trim()).map(line => ({ unit, line }))))
}

export function spokenLines(doc: ShotDocument, translations: Record<string, string>) {
  return [...dialogueNodes(doc)].map(node => {
    const english = node.translationId && translations[node.translationId]?.trim()
    return { english, text: english || spokenText(node.content.filter(item => typeof item === 'string').join('')) }
  }).filter(line => line.text.trim())
}
