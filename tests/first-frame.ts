import { strict as assert } from 'node:assert'
import { createCharacterConfig, createSceneConfig, createShot } from '../src/defaults'
import { migrateLegacyFirstFrame, parseShotComments } from '../src/firstFrame'
import { migrateTimingBlocks, outputShotTiming } from '../src/precisionTiming'
import { composePrompt, composeShotDetail } from '../src/prompt'
import { shotReferenceRanges } from '../src/shotBlocks'
import type { GlobalConfig } from '../src/types'

const config = {
  prompt: {
    activeProfileId: 'test',
    referenceMode: 'detailed',
    profiles: [{ id: 'test', basePrefix: '', baseSuffix: '', sceneRolePrefix: '', sceneRoleSuffix: '', shotPrefix: '' }],
  },
} as GlobalConfig
const shot = createShot()
shot.showOutputSeconds = false
shot.text = '李四：开门。\n继续向前。\n李四：你好。'
shot.characters = [createCharacterConfig('李四', true)]
shot.precisionTiming = [{ lineStart: 0, firstFrame: true, tenths: 34 }, { lineStart: shot.text.indexOf('继续'), hidden: true }, { lineStart: shot.text.lastIndexOf('李四') }]
const firstFrame = outputShotTiming(shot)
assert.equal(firstFrame.bodyStart, shot.text.lastIndexOf('李四'))
assert.equal(firstFrame.requestedTenths, 14)
assert.deepEqual(firstFrame.rows.map(row => row.segments.map(piece => piece.sourceText)), [['你好。']])
assert.equal(composeShotDetail(config, shot), '远景。\n李四：开门。\n继续向前。\n\n李四：你好。')
shot.showOutputSeconds = true
const detail = composeShotDetail(config, shot)
assert.equal(detail, '0-0.5秒：远景。\n李四：开门。\n继续向前。\n\n0.5-1.4秒\n李四：你好。')
assert(composePrompt(config, shot).endsWith(detail))
delete shot.precisionTiming[0].firstFrame
assert.equal(outputShotTiming(shot).rows[0].extras[0].tenths, 34)
assert(composeShotDetail(config, shot).includes('李四：开门。'))

shot.showOutputSeconds = false
shot.text = '仅有首帧。\n没有下一镜。'
shot.precisionTiming = [{ lineStart: 0, firstFrame: true }, { lineStart: shot.text.indexOf('没有'), hidden: true }]
assert.equal(outputShotTiming(shot).requestedTenths, 5)
assert.equal(composeShotDetail(config, shot), '远景。\n仅有首帧。\n没有下一镜。')

shot.text = ' /*首帧旧注释\n仍是注释*/开门。\n进屋。'
shot.precisionTiming = [{ lineStart: 0, firstFrame: true }]
shot.scenes = [createSceneConfig(), createSceneConfig('医院', '白天', '室内')]
const blankFrame = composeShotDetail(config, shot, undefined, 8, [], '2-1-1', 'basic')
assert.equal(blankFrame, '远景。\n[白天·医院.png] \n\n开门。\n进屋。')
assert.equal(outputShotTiming(shot).requestedTenths, 45)
assert.equal(parseShotComments(shot.text).timingText.length, shot.text.length)

const source = ' /*首帧开场\n抬头。*/[杯子]\n走开。\n/*普通注释*/'
const legacy = { ...createShot(), text: source, firstFrameMode: true, firstFrameLayout: undefined }
const reference = source.indexOf('[杯子]')
legacy.inlineBlocks = [{ kind: 'reference', from: reference, to: reference + '[杯子]'.length, showPrefix: false }]
legacy.precisionTiming = [{ lineStart: source.indexOf('走开'), tenths: 27 }]
migrateLegacyFirstFrame(legacy)
legacy.showOutputSeconds = false
assert.equal(legacy.text, '首帧开场\n抬头。[杯子]\n走开。\n/*普通注释*/')
assert.equal('firstFrameLayout' in legacy, false)
assert.equal('firstFrameMode' in legacy, false)
assert.equal(shotReferenceRanges(legacy.text, legacy.inlineBlocks)[0].from, legacy.text.indexOf('[杯子]'))
assert.equal(legacy.precisionTiming[0].firstFrame, true)
assert.equal(legacy.precisionTiming[1].hidden, true)
assert.equal(outputShotTiming(legacy).requestedTenths, 32)
assert.equal(composeShotDetail(config, legacy), '远景。\n首帧开场\n抬头。 [杯子.png] \n\n走开。')
const migrated = JSON.stringify(legacy)
migrateLegacyFirstFrame(legacy)
assert.equal(JSON.stringify(legacy), migrated)

const oldSameLine = { ...createShot(), text: '/*开场*/正文。', firstFrameMode: true, firstFrameLayout: undefined }
oldSameLine.precisionTiming = [{ lineStart: 0, tenths: 40 }]
migrateLegacyFirstFrame(oldSameLine)
assert.equal(oldSameLine.text, '开场\n正文。')
assert.equal(outputShotTiming(oldSameLine).requestedTenths, 45)

const oldBlank = { ...createShot(), text: '原本的正文。', firstFrameMode: true, firstFrameLayout: undefined }
migrateLegacyFirstFrame(oldBlank)
oldBlank.timingBlocks = undefined
migrateTimingBlocks(oldBlank)
oldBlank.showOutputSeconds = false
assert.equal(oldBlank.text, '\n原本的正文。')
assert.equal(composeShotDetail(config, oldBlank), '远景。\n[场景.png] \n\n原本的正文。')
assert.equal(outputShotTiming(oldBlank).requestedTenths, 25)

shot.text = '【【正文括号】】/*普通注释*/\n继续。'
shot.precisionTiming = [{ lineStart: 0, firstFrame: true }, { lineStart: shot.text.indexOf('继续') }]
assert.equal(parseShotComments(shot.text).ranges.length, 1)
assert.equal(composeShotDetail(config, shot), '远景。\n【【正文括号】】\n\n继续。')
console.log('First-frame prompt, timing and migration checks passed.')
