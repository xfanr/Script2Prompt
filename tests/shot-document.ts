import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { createEpisode, createShotDetail } from '../src/defaults'
import { readShotClipboard } from '../src/shotClipboard'
import { documentForDetail, editorFields, restoreEpisode, shotDocumentSchema, storeEpisode } from '../src/shotDocument'

const schema = z.toJSONSchema(shotDocumentSchema, { reused: 'ref' })
const path = 'docs/shot.schema.json'
if (process.argv.includes('--schema')) writeFileSync(path, JSON.stringify(schema, null, 2) + '\n')
assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), JSON.parse(JSON.stringify(schema)))

const sample = shotDocumentSchema.parse({ format: 'script2prompt', version: 4, content: [
  { type: 'shot', camera: { scale: '全景' }, content: ['走廊尽头。'] },
  { type: 'shot', camera: { text: '只拍门缝。' }, content: ['门开了。', '屋内无人。'] },
  { type: 'shot', content: ['林晚回头。'] },
] })
const exampleFields = editorFields(sample)
assert.equal(exampleFields.text, '走廊尽头。\n门开了。\n屋内无人。\n林晚回头。')
assert.deepEqual(exampleFields.precisionTiming?.map(block => block.camera),
  sample.content.map(node => typeof node === 'object' && node.type === 'shot' ? node.camera : undefined))
assert.equal(exampleFields.timingSegments.length, 0)

const fields = editorFields(shotDocumentSchema.parse({
  format: 'script2prompt', version: 4, durationLimit: 15, content: [
    { type: 'firstFrame', content: ['会所内灯光昏暗。'] },
    { type: 'shot', camera: { movement: '缓慢推进' }, content: [
      { type: 'action', duration: 2, content: ['陈琬婷拿起', { type: 'reference', value: '梁颜欢的手机', showPrefix: false }, '，神色凝重。'] },
      { type: 'dialogue', speaker: '陈琬婷', description: '紧张', speed: 5, duration: 2.5, content: ['你在干什么？'] },
    ] },
    { type: 'shot', content: ['梁颜欢愣住了。'] },
  ],
}))
assert.equal(fields.text, '会所内灯光昏暗。\n陈琬婷拿起[梁颜欢的手机]，神色凝重。\n陈琬婷（紧张）：你在干什么？\n梁颜欢愣住了。')
assert.ok(fields.inlineBlocks[0].kind === 'reference')
assert.equal(fields.inlineBlocks[0].showPrefix, false)
assert.equal(fields.durationLimitSeconds, 15)
assert.equal(fields.precisionTiming?.[0].firstFrame, true)
assert.equal(fields.precisionTiming?.[1].camera?.movement, '缓慢推进')
assert.equal(fields.timingSegments.find(t => t.kind === 'dialogue')?.durationTenths, 25)

const episode = createEpisode()
Object.assign(episode.shots[0], fields)
episode.shots[0].detailVersions.push({ id: 'alt', detail: { ...createShotDetail(), text: '第二版' } })
const assets = [{ name: '陈琬婷' }] as typeof episode.characters
const stored = storeEpisode(episode, assets)
const json = JSON.stringify(stored)
assert.doesNotMatch(json, /"(from|to|lineStart|sourceText|precisionTiming|timingSegments|inlineBlocks)"\s*:/)
const restored = restoreEpisode(JSON.parse(json))
assert.equal(restored.shots[0].detailVersions[1].detail?.text, '第二版')
assert.equal(restored.shots[0].text, fields.text)
assert.equal(JSON.stringify(storeEpisode(restored, assets)), json)
assert.equal(restoreEpisode(episode).shots[0].text, fields.text)

assert.equal(readShotClipboard('{"format":"script2prompt",'), 'invalid')
const fragment = { format: 'script2prompt-fragment', version: 4, content: ['拿起', { type: 'reference', value: '钥匙' }, '。'] }
const part = readShotClipboard(JSON.stringify(fragment))
assert.ok(part && typeof part === 'object')
assert.equal(part.text, '拿起[钥匙]。')
assert.equal(readShotClipboard(JSON.stringify({ ...fragment, version: 5 })), 'unsupported')
for (const content of [[{ type: 'bad' }], ['正文', { type: 'firstFrame', content: [] }], [{ type: 'dialogue', speed: 9, content: ['你好'] }]]) {
  assert.equal(readShotClipboard(JSON.stringify({ ...sample, content })), 'invalid')
}
const mixed = editorFields(shotDocumentSchema.parse({ format: 'script2prompt', version: 4, content: [
  { type: 'firstFrame', camera: { scale: '远景' }, content: [] },
  { type: 'shot', content: [
    { type: 'dialogue', speaker: '林晚OS', description: '迟疑', content: ['等等'] },
    { type: 'action', duration: 0, content: ['拿起', { type: 'reference', value: '林晚：手机' }, '。'] },
    { type: 'paragraph', content: [{ type: 'presetStart' }, '转身', { type: 'presetEnd' }] },
    '  林晚VO:  你好！\t', '', '/*注释*/  [普通文本] 😀', '/*多行', '注释*/',
  ] },
] }))
const reread = editorFields(documentForDetail(mixed, ['林晚']))
assert.equal(reread.text, mixed.text)
assert.deepEqual(reread.inlineBlocks, mixed.inlineBlocks)
assert.deepEqual(reread.precisionTiming, mixed.precisionTiming)
assert.ok(reread.timingSegments[0].kind === 'dialogue')
assert.equal(reread.timingSegments[0].durationTenths, undefined)
assert.ok(reread.timingSegments[1].kind === 'action')
assert.equal(reread.timingSegments[1].secondsPerShot, 0)
console.log('Shot document checks passed')
