import { strict as assert } from 'node:assert'
import { createCharacterConfig, createSceneConfig, createShot } from '../src/defaults'
import { parseShotComments } from '../src/firstFrame'
import { outputShotTiming } from '../src/precisionTiming'
import { composePrompt, composeShotDetail } from '../src/prompt'
import { shotText } from '../src/shotDocument'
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
shot.content = [
  { type: 'firstFrame', tenths: 34, content: [{type:'dialogue', speaker:'李四', content:['开门。']}, '继续向前。'] },
  { type: 'shot', content: [{type:'dialogue', speaker:'李四', content:['你好。']}] },
]
shot.characters = [createCharacterConfig('李四', true)]
const firstFrame = outputShotTiming(shot)
assert.equal(firstFrame.bodyStart, shotText(shot).lastIndexOf('李四'))
assert.equal(firstFrame.requestedTenths, 14)
assert.deepEqual(firstFrame.rows.map(row => row.segments.map(piece => piece.sourceText)), [['你好。']])
assert.equal(composeShotDetail(config, shot), '远景。\n李四：开门。\n继续向前。\n\n李四：你好。')
shot.showOutputSeconds = true
const detail = composeShotDetail(config, shot)
assert.equal(detail, '0-0.5秒：远景。\n李四：开门。\n继续向前。\n\n0.5-1.4秒\n李四：你好。')
assert(composePrompt(config, shot).endsWith(detail))
assert(typeof shot.content[0] === 'object' && shot.content[0].type === 'firstFrame')
shot.content[0].type = 'shot'
assert.equal(outputShotTiming(shot).rows[0].extras[0].tenths, 34)
assert(composeShotDetail(config, shot).includes('李四：开门。'))

shot.showOutputSeconds = false
shot.content = [{ type: 'firstFrame', content: ['仅有首帧。', '没有下一镜。'] }]
assert.equal(outputShotTiming(shot).requestedTenths, 5)
assert.equal(composeShotDetail(config, shot), '远景。\n仅有首帧。\n没有下一镜。')

shot.content = [{ type: 'firstFrame', content: [' /*首帧旧注释', '仍是注释*/开门。', '进屋。'] }]
shot.scenes = [createSceneConfig(), createSceneConfig('医院', '白天', '室内')]
const blankFrame = composeShotDetail(config, shot, undefined, 8, [], '2-1-1', 'basic')
assert.equal(blankFrame, '远景。\n[白天·医院.png] \n\n开门。\n进屋。')
assert.equal(outputShotTiming(shot).requestedTenths, 45)
assert.equal(parseShotComments(shotText(shot)).timingText.length, shotText(shot).length)

console.log('First-frame checks passed')
