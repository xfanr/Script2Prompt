import { canonicalJson } from './dataFiles'
import { createId } from './defaults'
import type { AppState, Episode, EpisodeGroup, PointInvoice } from './types'

export type ProjectCopy = { group: EpisodeGroup; episodes: Episode[]; source: string }
export type ProjectChoice = 'first' | 'second' | 'both'
export type ResolveProject = (a: ProjectCopy, b: ProjectCopy) => Promise<ProjectChoice | null>

// Older JSON imports regenerated these IDs. Compare the relationships by position,
// without rewriting text, translation keys or external canvas resource IDs.
function signature({ group, episodes }: ProjectCopy) {
  const ids = new Map<string, string>([[group.id, 'project']])
  const ordered = [...episodes].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN', { numeric: true }))
  ordered.forEach((ep, i) => {
    ids.set(ep.id, 'episode:' + i)
    ep.units.forEach((unit, j) => ids.set(unit.id, 'unit:' + i + ':' + j))
    ep.shots.forEach((shot, j) => {
      ids.set(shot.id, 'shot:' + i + ':' + j)
      shot.detailVersions.forEach((v, k) => ids.set(v.id, 'version:' + i + ':' + j + ':' + k))
    })
  })
  const data = { group, episodes: ordered.map(ep => ({
    ...ep, characters: group.characters ?? ep.characters,
    confirmedMaterialReferences: group.confirmedMaterialReferences,
  })) }
  return canonicalJson(JSON.parse(JSON.stringify(data, function (key, value) {
    if ((key === 'nodes' || key === 'videos') && this === group.dreamina)
      return Object.fromEntries(Object.entries(value).map(([id, node]) => [ids.get(id) ?? id, node]))
    if (key === 'id' && 'detailVersions' in this) return
    if (key === 'pendingDetection' || key === 'autoSyncNotice' || key === 'undoCharacters') return
    if (key === 'id' && ('statusText' in this || 'includeVoice' in this)) return
    if (typeof value === 'string' && ['id','groupId','episodeId','referenceEpisodeId','unitId','selectedUnitId'].includes(key))
      return ids.get(value) ?? value
    return value
  })))
}

function relink(invoices: PointInvoice[], ids: Map<string, string>) {
  for (const invoice of invoices) for (const usage of invoice.usages) {
    const seen = new Set<string>()
    usage.episodes = usage.episodes.filter(ref => {
      ref.episodeId = ids.get(ref.episodeId) ?? ref.episodeId
      if (seen.has(ref.episodeId)) return false
      seen.add(ref.episodeId)
      return true
    })
  }
}

export async function reconcileProjects(state: AppState, sources: Map<string, string>, resolve: ResolveProject,
  backup?: AppState) {
  const kept: ProjectCopy[] = []
  const aliases = new Map<string, string>()
  const copies = (data: AppState) => data.episodeGroups.map(group => ({
    group, episodes: data.episodes.filter(ep => ep.groupId === group.id),
    source: data === backup ? '备份' : sources.get(group.id) ?? '本地',
  }))
  const list = copies(state)
  if (backup) list.push(...copies(backup))
  for (let copy of list) {
    const sameId = kept.find(item => item.group.id === copy.group.id)
    const matches = kept.filter(item => item.group.title.trim() === copy.group.title.trim())
    if (!sameId && !matches.length) { kept.push(copy); continue }
    const content = signature(copy)
    const equal = matches.find(item => signature(item) === content)
    const previous = equal ?? sameId ?? matches[0]
    const choice = equal ? (copy.source === '云端' ? 'second' : 'first') : await resolve(previous, copy)
    if (!choice) return false
    if (choice === 'both') {
      if (sameId && backup) {
        // Fork only the incoming copy. Version IDs are also the keys of canvas nodes.
        const ids = new Map([[copy.group.id, createId('group')]])
        for (const ep of copy.episodes) {
          ids.set(ep.id, createId('episode'))
          for (const unit of ep.units) ids.set(unit.id, createId('unit'))
          for (const shot of ep.shots) {
            ids.set(shot.id, createId('shot'))
            for (const v of shot.detailVersions) if (!ids.has(v.id)) ids.set(v.id, createId('shot-detail'))
          }
        }
        copy = JSON.parse(JSON.stringify(copy, (key, value) =>
          ['id','groupId','episodeId','referenceEpisodeId','unitId','selectedUnitId'].includes(key) ? ids.get(value) ?? value : value))
        const canvas = copy.group.dreamina
        if (canvas) canvas.nodes = Object.fromEntries(Object.entries(canvas.nodes).map(([id, node]) => [ids.get(id) ?? id, node]))
        if (canvas?.videos) canvas.videos = Object.fromEntries(Object.entries(canvas.videos).map(([id, video]) => [ids.get(id) ?? id, video]))
        relink(backup.pointInvoices, ids)
      }
      kept.push(copy)
      continue
    }
    const [drop, keep] = choice === 'first' ? [copy, previous] : [previous, copy]
    const available = [...keep.episodes]
    for (const episode of drop.episodes) {
      const index = available.findIndex(ep => ep.id === episode.id || ep.title === episode.title)
      if (index < 0) continue
      const id = available.splice(index, 1)[0].id
      if (id !== episode.id) {
        for (const [old, target] of aliases) if (target === episode.id) aliases.set(old, id)
        aliases.set(episode.id, id)
      }
    }
    if (choice === 'second') kept[kept.indexOf(previous)] = copy
  }
  state.episodeGroups = kept.map(item => item.group)
  state.episodes = kept.flatMap(item => item.episodes)
  relink(state.pointInvoices, aliases)
  if (backup) relink(backup.pointInvoices, aliases)
  state.activeEpisodeId = aliases.get(state.activeEpisodeId) ?? state.activeEpisodeId
  if (!state.episodes.some(ep => ep.id === state.activeEpisodeId)) state.activeEpisodeId = state.episodes[0]?.id ?? ''
  return true
}
