import { jsonLanguage } from '@codemirror/lang-json'
import { readShotDocument } from './shotClipboard'
import { shotText, type ShotDocument } from './shotDocument'
import type { PreparedEpisode } from './types'

export function batchEpisodes(episodes: PreparedEpisode[]) {
  return episodes.filter(ep => ep.action !== 'skip').map(ep => ({
    number: ep.number,
    shots: ep.units.flatMap(unit => unit.shots.map((shot, index) => ({
      key: `${ep.number}-${unit.unitNumber}-${index + 1}`, id: shot.id, text: shotText(shot),
    })).filter(shot => shot.text.trim())),
  })).filter(ep => ep.shots.length).sort((a, b) => a.number - b.number)
}

type BatchShot = ReturnType<typeof batchEpisodes>[number]['shots'][number]

export function exportShotText(shots: BatchShot[]) {
  return shots.map(shot => `--- ${shot.key}\n${shot.text}`).join('\n\n')
}

export function readShotBatch(text: string, originals: ReadonlyMap<string, BatchShot>) {
  let data
  try { data = JSON.parse(text) }
  catch (error) { throw Error('JSON 语法错误，' + (error as SyntaxError).message) }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.keys(data).length)
    throw Error('请提供以分镜号为键的 JSON 对象，如 {"24-1-1":[…]}')

  // JSON.parse 会覆盖同名键，从语法树读取顶层键以保留重复项。
  const properties = jsonLanguage.parser.parse(text).topNode.firstChild!.getChildren('Property')
  const entries: { key: string; id: string; content: ShotDocument }[] = []
  const seen = new Set<string>()
  for (const property of properties) {
    const name = property.firstChild!
    const key: string = JSON.parse(text.slice(name.from, name.to))
    if (seen.has(key)) throw Error(`分镜号 ${key} 重复`)
    seen.add(key)
    const original = originals.get(key)
    if (!original) throw Error(`找不到分镜 ${key}，请核对编号和集数`)
    const content = readShotDocument(data[key])
    if (typeof content === 'string') throw Error(`${key} · ${content}`)
    if (!content.length || content.some(node => typeof node === 'string' || node.type !== 'shot' || !node.content.length))
      throw Error(`${key} · 需要由含正文的 shot 节点组成的数组`)
    const body = shotText({ content })
    if (body !== original.text) {
      const lines = body.split('\n')
      const expected = original.text.split('\n')
      const index = expected.findIndex((line, i) => line !== lines[i])
      throw Error(`${key} · 第 ${(index < 0 ? expected.length : index) + 1} 行与原文不一致`)
    }
    entries.push({ key, id: original.id, content })
  }
  return entries
}
