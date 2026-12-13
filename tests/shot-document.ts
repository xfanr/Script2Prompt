import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { createEpisode, createShotDetail } from '../src/defaults'
import { readShotClipboard } from '../src/shotClipboard'
import { projectDocument, shotDocumentSchema, type ShotDocument } from '../src/shotDocument'
import { editContent, selectedContent } from '../src/shotEditing'

const schema = z.toJSONSchema(shotDocumentSchema, { reused: 'ref' })
const path = 'docs/shot.schema.json'
if (process.argv.includes('--schema')) writeFileSync(path, JSON.stringify(schema, null, 2) + '\n')
assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), JSON.parse(JSON.stringify(schema)))

const sample = shotDocumentSchema.parse([
  { type: 'shot', camera: { scale: '全景' }, content: ['走廊尽头。'] },
  { type: 'shot', camera: { text: '只拍门缝。' }, content: ['门开了。', '屋内无人。'] },
  { type: 'shot', content: ['林晚回头。'] },
])
const exampleFields = projectDocument(sample)
assert.equal(exampleFields.text, '走廊尽头。\n门开了。\n屋内无人。\n林晚回头。')
assert.deepEqual(exampleFields.precisionTiming?.map(block => block.camera),
  sample.map(node => typeof node === 'object' && node.type === 'shot' ? node.camera : undefined))
assert.equal(exampleFields.timing.length, 4)

const document = shotDocumentSchema.parse([
  { type: 'firstFrame', content: ['会所内灯光昏暗。'] },
  { type: 'shot', camera: { movement: '缓慢推进' }, content: [
    { type: 'action', duration: 2, content: ['陈琬婷拿起', { type: 'reference', value: '梁颜欢的手机', showPrefix: false }, '，神色凝重。'] },
    { type: 'dialogue', speaker: '陈琬婷', description: '紧张', speed: 5, duration: 2.5, content: ['你在干什么？'] },
  ] },
  { type: 'shot', content: ['梁颜欢愣住了。'] },
])
const fields = projectDocument(document)
assert.equal(fields.text, '会所内灯光昏暗。\n陈琬婷拿起[梁颜欢的手机]，神色凝重。\n陈琬婷（紧张）：你在干什么？\n梁颜欢愣住了。')
assert.equal(fields.inlineBlocks.find(block => block.kind === 'reference')?.showPrefix, false)
assert.ok(!('durationLimitSeconds' in fields))
assert.equal(fields.precisionTiming?.[0].firstFrame, true)
assert.equal(fields.precisionTiming?.[1].camera?.movement, '缓慢推进')
assert.equal(fields.timing.map(piece => piece.config).find(t => t.kind === 'dialogue')?.durationTenths, 25)

const episode = createEpisode()
episode.shots[0].content = document
episode.shots[0].detailVersions.push({ id: 'alt', detail: { ...createShotDetail(), content: ['第二版'] } })
const json = JSON.stringify(episode)
assert.doesNotMatch(json, /"(from|to|lineStart|sourceText|precisionTiming|timingSegments|inlineBlocks)"\s*:/)
assert.deepEqual(readShotClipboard(JSON.stringify(document)), document)
assert.deepEqual(JSON.parse(json).shots[0].content, document)

for (const json of ['{"format":"script2prompt","version":4,"content":[]}', '["普通","数组"]', '[1,2]', '[{"type":"item"}]', '[]']) {
  assert.equal(readShotClipboard(json), undefined)
}
const fragment = [{ type: 'paragraph', content: ['拿起', { type: 'reference', value: '钥匙' }, '。'] }]
const part = readShotClipboard(JSON.stringify(fragment))
assert.ok(part && typeof part === 'object')
assert.equal(projectDocument(part).text, '拿起[钥匙]。')
for (const content of [[{ type: 'bad' }], ['正文', { type: 'firstFrame', content: [] }], [{ type: 'dialogue', speed: 9, content: ['你好'] }]]) {
  assert.equal(typeof readShotClipboard(JSON.stringify(content), 'source'), 'string')
}
const mixedDoc = shotDocumentSchema.parse([
  { type: 'firstFrame', camera: { scale: '远景' }, content: [] },
  { type: 'shot', content: [
    { type: 'dialogue', speaker: '林晚OS', description: '迟疑', content: ['等等'] },
    { type: 'action', duration: 0, content: ['拿起', { type: 'reference', value: '林晚：手机' }, '。'] },
    { type: 'paragraph', content: [{ type: 'presetStart' }, '转身', { type: 'presetEnd' }] },
    '  林晚VO:  你好！\t', '', '/*注释*/  [普通文本] 😀', '/*多行', '注释*/',
  ] },
 ])
const mixed = projectDocument(mixedDoc)
const reread = projectDocument(readShotClipboard(JSON.stringify(mixedDoc)) as ShotDocument)
assert.equal(reread.text, mixed.text)
assert.deepEqual(reread.inlineBlocks, mixed.inlineBlocks)
assert.deepEqual(reread.precisionTiming, mixed.precisionTiming)
assert.ok(reread.timing[0].config.kind === 'dialogue')
assert.equal(reread.timing[0].config.durationTenths, undefined)
assert.ok(reread.timing[1].config.kind === 'action')
assert.equal(reread.timing[1].config.secondsPerShot, 0)
assert.equal(readShotClipboard('[{"type":"action","name":"save"}]'), undefined)
const badSpeed = readShotClipboard('[{"type":"shot","content":["走。",{"type":"dialogue","speed":9,"content":["好。"]}]}]')
assert.match(String(badSpeed), /第 1 项镜头.*第 2 项台词.*speed.*4～8/)
assert.match(String(readShotClipboard('[{"type":"shot","content":[],"camer":{}}]')), /camer/)

const split: ShotDocument = [{ type: 'shot', content: [{ type: 'paragraph', content: [
  { type: 'action', content: ['她点头。'], duration: 1 },
  { type: 'action', content: ['她点头。'], duration: 3 },
  { type: 'dialogue', speaker: '甲', content: ['好。'], duration: 4 },
  { type: 'action', content: ['VO：屏幕文字'], duration: 2 },
] }] }]
const range = { first: 0, last: 0, from: 5, to: 5, includeHeader: false }
const changed = editContent(split, range, ['又'], ['甲'])
const view = projectDocument(changed)
assert.equal(view.text, '她点头。她又点头。甲：好。VO：屏幕文字')
assert.deepEqual(view.timing.map(({ config: t }) => t.kind === 'action' ? t.secondsPerShot : t.durationTenths), [1, 3, 40, 2])
assert.equal(projectDocument(split).text, '她点头。她点头。甲：好。VO：屏幕文字')
assert.deepEqual(selectedContent(changed, { ...range, from: 4, to: 9 }), [{ type: 'action', duration: 3, content: ['她又点头。'] }])
console.log('Shot document checks passed')
