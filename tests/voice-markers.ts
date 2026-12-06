import { normalizeGlobalConfig } from '../src/config'
import { createCharacterAsset, createCharacterConfig, createShot } from '../src/defaults'
import { migrateLegacyFirstFrame } from '../src/firstFrame'
import { composePrompt, composeShotDetail, findPhoneVoiceMatches, formatPhoneVoiceText, formatShotDetailText } from '../src/prompt'
import { normalizeShotTimeSettings, outputShotTiming, precisionTimingLabel, segmentTenths } from '../src/precisionTiming'
import { shotTextTokens } from '../src/shotTextTokens'
import { normalizeShotInlineBlocks, protectLiteralShotReferences, shotReferenceRanges } from '../src/shotBlocks'
import { analyzeDialogueTiming, analyzeTimingRange, identifyShotDialogueBlocks, normalizeTimingSegments, reconcileTimingSegments, resolveTimingSegments } from '../src/timing'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export async function runVoiceMarkerTests() {
  const config = normalizeGlobalConfig(await (await fetch('/config/default-config.json')).json())!
  const results: { name: string; passed: boolean; error?: string }[] = []
  function test(name: string, action: () => void) {
    try { action(); results.push({ name, passed: true }) }
    catch (error) { results.push({ name, passed: false, error: String(error) }) }
  }
  const examples = [
    ['角色OS', '角色OS（使用@的音色，嘴巴紧闭）'],
    ['角色OS（情绪坚定）', '角色OS（使用@的音色，情绪坚定，嘴巴紧闭）'],
    ['VO', 'VO（使用@的音色）'],
    ['VO（情绪兴奋）', 'VO（使用@的音色，情绪兴奋）'],
    ['手机VO', '手机传来的VO（使用@的音色）'],
    ['OS', 'OS（使用@的音色，嘴巴紧闭）'],
    ['手机VO（焦急）', '手机传来的VO（使用@的音色，焦急）'],
  ]
  test('All five requested mappings, standalone OS and phone emotions render exactly', () => {
    examples.forEach(([source, expected]) => assert(formatShotDetailText(source) === expected, `${source}: ${formatShotDetailText(source)}`))
  })
  test('Lowercase markers, English brackets and empty brackets normalize without changing punctuation', () => {
    assert(formatShotDetailText('程鹏os(情绪坚定)：别动！') === '程鹏OS（使用@的音色，情绪坚定，嘴巴紧闭）：别动！', 'OS case or brackets wrong')
    assert(formatShotDetailText('vo(情绪兴奋):来了。') === 'VO（使用@的音色，情绪兴奋）:来了。', 'VO case or punctuation wrong')
    assert(formatShotDetailText('手机vO(焦急)') === '手机传来的VO（使用@的音色，焦急）', 'phone marker case wrong')
    assert(formatShotDetailText('OS（）\nVO()\n手机VO（ ）') === 'OS（使用@的音色，嘴巴紧闭）\nVO（使用@的音色）\n手机传来的VO（使用@的音色）', 'empty note inserted an extra comma')
  })
  test('Multiple markers and bare markers before whitespace or punctuation render in one pass', () => {
    assert(formatShotDetailText('程鹏OS：别动。\nVO:开始。\n手机VO！\nOS VO，手机VO。') === '程鹏OS（使用@的音色，嘴巴紧闭）：别动。\nVO（使用@的音色）:开始。\n手机传来的VO（使用@的音色）！\nOS（使用@的音色，嘴巴紧闭） VO（使用@的音色），手机传来的VO（使用@的音色）。', 'multiple marker rendering wrong')
  })
  test('Ordinary words, legacy narration and inline Chinese prose stay unchanged', () => {
    const text = 'BIOS COSMOS VOICE EVOLUTION DEVOPS\n内心OS音，不张嘴，音色参考@\n普通OS文字，普通VO文字，手机VOICE。\n程鹏：你好。'
    assert(formatShotDetailText(text) === text, 'ordinary text rewritten')
  })
  test('Unclosed, mismatched, nested or multiline marker brackets stay unchanged', () => {
    for (const marker of ['程鹏OS', 'VO', '手机VO']) {
      for (const suffix of ['（未闭合', '(未闭合', '（情绪坚定)', '(情绪坚定）', '（情绪（坚定））', '(情绪(坚定))', '（情绪\n坚定）', '(情绪\r\n坚定)']) {
        const text = marker + suffix
        assert(formatShotDetailText(text) === text, `malformed brackets changed: ${text}`)
      }
    }
  })
  test('Existing fixed phrases are not duplicated and rendering remains idempotent', () => {
    for (const [source] of examples) {
      const formatted = formatShotDetailText(source)
      assert(formatShotDetailText(formatted) === formatted, `not idempotent: ${source}`)
    }
    assert(formatShotDetailText('OS（情绪坚定，嘴巴紧闭）') === 'OS（使用@的音色，情绪坚定，嘴巴紧闭）', 'mouth instruction duplicated')
    assert(formatShotDetailText('OS（情绪坚定，音色参考@）') === 'OS（使用@的音色，情绪坚定，嘴巴紧闭）', 'voice instruction duplicated')
    assert(formatShotDetailText('VO（音色参考@）') === 'VO（使用@的音色）', 'VO instruction duplicated')
  })
  test('Phone-only formatter stays phone-only and highlight matching remains unchanged', () => {
    assert(formatPhoneVoiceText('OS\nVO\n手机VO（焦急）') === 'OS\nVO\n手机传来的VO（使用@的音色，焦急）', 'phone helper modified other markers')
    assert(formatPhoneVoiceText('手机传来的VO（使用@的音色，焦急）') === '手机传来的VO（使用@的音色，焦急）', 'phone helper not idempotent')
    assert(findPhoneVoiceMatches('手机VO\n手机vo(焦急)\nVO').map((match) => match[0]).join('/') === '手机VO/手机vo(焦急)', 'phone highlight matching changed')
  })
  test('Dialogue remains editable text while prop tokens keep their source ranges', () => {
    const text = '林晚拿着[雨伞]。/*[注释]林晚*/\n林晚VO：「请陆远拿[钥匙]。」\n陆远回头。'
    const characters = [{ name: '林晚', includeVoice: true }, { name: '陆远', includeVoice: false }]
    const { marks, tokens } = shotTextTokens(text, characters)
    assert(tokens.map(token => text.slice(token.from, token.to)).join('/') === '[雨伞]/[钥匙]', 'prop ranges or dialogue editing changed')
    const names = marks.filter(mark => mark.className.startsWith('matched-character'))
    assert(names.map(mark => text.slice(mark.from, mark.to) + ' ' + mark.className).join() === '林晚 matched-character with-voice,林晚 matched-character with-voice,陆远 matched-character without-voice,陆远 matched-character without-voice', 'character colors or source ranges changed')
    assert(marks.some(mark => mark.className === 'voice-marker' && text.slice(mark.from, mark.to) === 'VO')
      && marks.some(mark => mark.className === 'script-note'), 'voice or note formatting was lost')
  })
  test('Typed dialogue is timed as text and saved legacy dialogue keeps its configured rate', () => {
    const shot = createShot()
    const characters = [{ name: '林晚', includeVoice: false }]
    shot.text = '林晚：普通文字。[普通方括号]\n手动台词。\n[实际道具]'
    const names = characters.map(character => character.name)
    const start = shot.text.indexOf('手动台词')
    shot.inlineBlocks = [
      { kind: 'dialogue', from: start, to: start + '手动台词。'.length, speechRate: 'fast' },
      { kind: 'reference', from: shot.text.indexOf('[实际道具]'), to: shot.text.length },
    ]
    const timing = resolveTimingSegments(shot.text, names, [], shot.inlineBlocks)
    const { tokens } = shotTextTokens(shot.text, characters, shot.inlineBlocks)
    assert(tokens.map(token => token.label).join('/') === '实际道具', 'plain text became an inline block')
    assert(timing.filter(segment => segment.config.kind === 'dialogue').map(segment => segment.config.speechRate).join() === 'medium,fast', 'typed or legacy dialogue was not timed')
    const imported = identifyShotDialogueBlocks(shot.text, names)
    assert(imported.length === 1 && imported[0].kind === 'dialogue' && imported[0].from === '林晚：'.length, 'script import did not distinguish dialogue from literal brackets')
    const detail = composeShotDetail(config, shot)
    assert(detail.includes('[普通方括号]') && detail.includes('[实际道具.png]'), 'prompt did not distinguish literal brackets and props')
  })
  test('Full prompts reuse rendering with first-frame mode, prefixes and supplied context without mutating source', () => {
    const shot = createShot()
    shot.firstFrameMode = true
    shot.text = '房间全景\n程鹏OS（情绪坚定）：别动！\n手机VO：收到。\nVO（兴奋）：开始！'
    const original = shot.text
    const profile = config.prompt.profiles.find((profile) => profile.id === config.prompt.activeProfileId)!
    profile.shotPrefix = '分镜前缀'
    const result = composePrompt(config, shot, undefined, 12)
    assert(result.includes('持续0.5秒，远景，房间全景\n分镜前缀'), 'first-frame or prefix changed')
    const formatted = '程鹏OS（使用@的音色，语速正常，情绪坚定，嘴巴紧闭）：别动！\n手机传来的VO（使用@的音色，语速正常）：收到。\nVO（使用@的音色，语速正常，兴奋）：开始！'
    assert(result.endsWith(formatted), 'full prompt did not combine voice instructions with speech rates')
    assert(!result.includes('内心OS音') && shot.text === original, 'legacy instruction or source mutation')
  })
  test('Precision timing uses one nonempty line for actions, dialogue, and all prompt outputs', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    shot.text = '首帧画面\n进屋。\n先摆手，林晚：一起出发。阿青：等我！\n\n开窗。'
    shot.inlineBlocks = identifyShotDialogueBlocks(shot.text, ['林晚', '阿青'])
    if (shot.inlineBlocks[1]?.kind === 'dialogue') shot.inlineBlocks[1].speechRate = 'fast'
    shot.firstFrameMode = true
    shot.timingDisplay = 'precise'
    shot.characters = ['林晚', '阿青'].map(name => createCharacterConfig(name, true))
    shot.precisionTiming = [{ lineStart: shot.text.indexOf('先摆手'), tenths: 5 }]
    const rows = outputShotTiming(shot).rows
    assert(rows.map(row => row.tenths).join() === '20,27,20' && rows[1].segments.filter(piece => piece.kind === 'dialogue').length === 2, 'incorrect timing units, default or dialogue sum')
    assert(precisionTimingLabel(rows[0]) === '分镜2：（2.0秒。）', 'label did not keep the decimal digit')
    const detail = composeShotDetail(config, shot, profile.id, 7.2)
    assert(detail.startsWith('分镜1：（0.5秒。远景。）首帧画面\n分镜2：（2.0秒。）进屋。'), 'first-frame or first precision label is incorrect')
    assert(detail.includes('\n分镜3：（2.7秒。）先摆手') && detail.includes('\n分镜4：（2.0秒。）开窗。') && !detail.includes('\n\n'), 'precision labels or paragraph spacing are incorrect')
    assert(composePrompt(config, shot, profile.id, 7.2).endsWith(detail) && shot.text.startsWith('首帧画面\n'), 'outputs differ or raw source was altered')
    shot.timingDisplay = 'ordinary'
    assert(!composeShotDetail(config, shot, profile.id, 7.2).includes('分镜2：') && outputShotTiming(shot).totalTenths === 72, 'ordinary mode changed time settings')
  })
  test('A prop after the first-frame closing brackets stays in the first frame and leaves body timing intact', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    const reference = '[林晚的包]'
    const source = `/*抬手。\n抬头。*/${reference}\n开门。\n走出去。`
    const from = source.indexOf(reference)
    shot.text = source
    shot.firstFrameMode = true
    shot.inlineBlocks = [{ kind: 'reference', from, to: from + reference.length }]
    shot.timingDisplay = 'precise'
    shot.precisionTiming = [{ lineStart: source.indexOf('开门'), tenths: 30 }]

    const literal = { ...shot, firstFrameLayout: undefined, inlineBlocks: [] }
    shot.firstFrameLayout = undefined
    migrateLegacyFirstFrame(shot)
    const detail = composeShotDetail(config, shot, profile.id)
    assert(detail === '分镜1：（0.5秒。远景。）抬手。\n抬头。包 [林晚的包.png] \n分镜2：（3.0秒。）开门。\n分镜3：（2.0秒。）走出去。', 'reference created an extra shot or moved the body timing')
    assert(outputShotTiming(shot).requestedTenths === 55, 'reference affected the recommended duration')
    assert(composePrompt(config, shot, profile.id).endsWith(detail), 'full prompt changed unexpectedly')

    migrateLegacyFirstFrame(literal)
    assert(composeShotDetail(config, literal, profile.id).includes('\n分镜2：（2.0秒。）[林晚的包]\n分镜3：（3.0秒。）开门。'), 'literal brackets were absorbed into the first frame')
    const nextLine = { ...shot, text: '抬头。\n[林晚的包]开门。', inlineBlocks: undefined }
    nextLine.precisionTiming = undefined
    assert(composeShotDetail(config, nextLine, profile.id).includes('\n分镜2：（2.0秒。）包 [林晚的包.png] 开门。'), 'the first reference on a body line was absorbed into the first frame')
  })
  test('Both SD modes reserve the first frame and proportionally round all rows including hidden ones', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    shot.text = '远景\n抬手。\n转身。\n开门。\n走出房间。'
    shot.firstFrameMode = true
    shot.timingDisplay = 'precise'
    shot.precisionTiming = outputShotTiming(shot).rows.map(row => ({ lineStart: row.lineStart, tenths: 200, ...(row.lineStart === shot.text.indexOf('转身') ? { hidden: true as const } : {}) }))
    for (const thirtySecondMode of [false, true]) {
      shot.thirtySecondMode = thirtySecondMode
      const limit = thirtySecondMode ? 300 : 150
      const timing = outputShotTiming(shot)
      assert(timing.firstFrame.tenths === 5 && timing.totalTenths === limit && timing.rows.reduce((sum, row) => sum + row.tenths, 0) === limit - 5, 'rounded output durations do not match the SD limit')
      const [first, second, third] = timing.rows
      assert(timing.requestedTenths === 805 && timing.rows.map(row => row.number).join() === '2,3,4', 'raw total or numbering changed')
      assert(first.requestedTenths === 400 && first.segments.length === 2 && Math.abs(first.tenths - (limit - 5) / 2) < 1
        && [second, third].every(row => Math.abs(row.tenths - (limit - 5) / 4) < 1), 'unmarked continuation was not grouped and scaled with its previous block')
      const detail = composeShotDetail(config, shot, profile.id)
      assert(detail.includes('\n转身。\n') && !detail.includes('20秒'), 'the unmarked paragraph got a label or output was not scaled')
      assert(shot.precisionTiming.every(row => row.tenths === 200) && composePrompt(config, shot, profile.id).endsWith(detail), 'scaling changed stored timing or full output')
    }
  })
  test('Action and dialogue pieces keep source order and their durations add up', () => {
    const shot = createShot()
    shot.text = '抬手。林晚：开始。开窗。林晚：等一下！转身。'
    shot.inlineBlocks = ['开始。', '等一下！'].map(word => ({ kind: 'dialogue', from: shot.text.indexOf(word), to: shot.text.indexOf(word) + word.length, speechRate: 'medium' }))
    const names = ['林晚']
    shot.timingSegments = reconcileTimingSegments(shot.text, names, [], shot.inlineBlocks)
    const [firstAction, firstDialogue, secondAction, secondDialogue] = shot.timingSegments
    assert(firstAction.kind === 'action' && firstDialogue.kind === 'dialogue' && secondAction.kind === 'action' && secondDialogue.kind === 'dialogue', 'pieces are out of source order')
    firstAction.secondsPerShot = 3
    firstDialogue.durationTenths = 15
    secondDialogue.durationTenths = 40
    const timing = () => outputShotTiming(shot, resolveTimingSegments(shot.text, names, shot.timingSegments, shot.inlineBlocks))
    assert(timing().totalTenths === 125, 'all action and dialogue durations should contribute to the total')
    secondDialogue.durationTenths = undefined
    assert(timing().totalTenths === 85 + segmentTenths(secondDialogue), 'restoring dialogue estimation changed unrelated pieces')
  })
  test('Timing pieces carry complete speaker cues separately from the spoken range', () => {
    const cue = '林晚 手机VO（压低声音）(急切)：  '
    const spoken = '快回来。'
    const text = `她扶住墙。${cue}${spoken}`
    const from = text.indexOf(spoken)
    const blocks = [{ kind: 'dialogue' as const, from, to: text.length, speechRate: 'medium' as const }]
    for (const names of [['林晚'], []]) {
      const [action, dialogue] = resolveTimingSegments(text, names, [], blocks)
      assert(action.sourceText === '她扶住墙。' && dialogue.dialoguePrefix === cue, 'cue omitted or action absorbed into cue')
      assert(dialogue.sourceText === spoken && dialogue.start === from && dialogue.config.sourceText === spoken, 'spoken timing range changed')
    }
    const imported = resolveTimingSegments(cue + spoken, ['林晚'], [])
    assert(imported.length === 1 && imported[0].dialoguePrefix === cue && imported[0].sourceText === spoken, 'imported dialogue lost its cue')
  })
  test('Parenthetical directions before a speaker cue belong to the dialogue without adding time', () => {
    const direction = '（切为过肩镜头，过梁颜欢的肩拍陈琬婷） (近景) '
    const cue = '陈琬婷：'
    const spoken = '好啊！你竟然偷了总裁专用章！'
    const names = ['陈琬婷']
    const text = direction + cue + spoken
    const blocks = [{ kind: 'dialogue' as const, from: text.indexOf(spoken), to: text.length, speechRate: 'medium' as const }]
    for (const [characters, marked] of [[names, undefined], [names, []], [[], blocks]] as const) {
      const pieces = resolveTimingSegments(text, [...characters], [], marked && [...marked])
      assert(pieces.length === 1 && pieces[0].dialoguePrefix === direction + cue, 'directions were not attached to the dialogue')
      assert(pieces[0].sourceText === spoken && !pieces[0].sourceTone, 'directions changed dialogue or tone')
      assert(segmentTenths(pieces[0].config) === Math.round(analyzeDialogueTiming(spoken, 'medium').totalSeconds * 10), 'directions added time')
    }
    const precedingAction = '她神色一转。'
    const pieces = resolveTimingSegments(precedingAction + text, names, [], [])
    assert(pieces.length === 2 && pieces[0].sourceText === precedingAction && pieces[1].dialoguePrefix === direction + cue, 'actual action was absorbed into dialogue')
    const separateLine = resolveTimingSegments('（门打开。）\n' + cue + spoken, names, [], [])
    assert(separateLine.length === 2 && separateLine[0].kind === 'action', 'a separate direction line was absorbed into dialogue')
  })
  test('A direction between two cues belongs to the next speaker even in saved dialogue ranges', () => {
    const text = '赵雅：等等。 （过肩镜头） 陈琬婷：好啊！'
    const nextCue = text.indexOf('陈琬婷')
    const blocks = [{ kind: 'dialogue' as const, from: text.indexOf('等等'), to: nextCue - 1, speechRate: 'slow' as const }]
    for (const marked of [undefined, [], blocks]) {
      const pieces = resolveTimingSegments(text, ['赵雅', '陈琬婷'], [], marked)
      assert(pieces.length === 2 && pieces[0].sourceText === '等等。', 'directions remained in the previous dialogue')
      assert(pieces[1].dialoguePrefix === '（过肩镜头） 陈琬婷：' && pieces[1].sourceText === '好啊！', 'directions were lost from the next dialogue')
    }
  })
  test('The 4 and 8 character speech rates survive loading both inline blocks and timing settings', () => {
    const text = '一二三四五六七八'
    for (const [speechRate, seconds] of [['very-slow', 2], ['medium', 8 / 6], ['very-fast', 1]] as const) {
      const [block] = normalizeShotInlineBlocks([{ kind: 'dialogue', from: 0, to: text.length, speechRate }], text)
      const [segment] = normalizeTimingSegments([{ kind: 'dialogue', sourceText: text, speechRate }])
      assert(block.kind === 'dialogue' && segment.kind === 'dialogue' && block.speechRate === speechRate && segment.speechRate === speechRate, 'speech rate was reset on load')
      assert(analyzeDialogueTiming(text, segment.speechRate).articulationSeconds === seconds, 'speech rate did not affect the estimate')
    }
  })
  test('Both modes combine visible speech rate and tone without changing timing or prop references', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    shot.text = '开始。接着说。[雨伞]'
    shot.inlineBlocks = [
      { kind: 'dialogue', from: 0, to: 3, speechRate: 'very-fast' },
      { kind: 'dialogue', from: 3, to: 7, speechRate: 'slow' },
      { kind: 'reference', from: 7, to: shot.text.length },
    ]
    shot.timingDisplay = 'precise'
    const total = outputShotTiming(shot).totalTenths
    const detail = composeShotDetail(config, shot, profile.id)
    assert(detail.includes('（语速极快）开始。（语速缓慢）接着说。') && detail.includes('[雨伞.png]'), 'precision output did not distinguish tags from references')
    const configs = reconcileTimingSegments(shot.text, [], [], shot.inlineBlocks)
    assert(configs[0].kind === 'dialogue' && configs[1].kind === 'dialogue', 'dialogue missing')
    configs[0].showSpeechRate = false
    configs[0].tonePresets = ['急切']
    configs[1].toneText = '人物的情绪是'
    shot.timingSegments = normalizeTimingSegments([configs[0], { ...configs[1], tonePresets: ['虚弱', '开心', '虚弱', '无效项'] }, ...configs.slice(2)])
    for (const mode of ['precise', 'ordinary'] as const) {
      shot.timingDisplay = mode
      const combined = composeShotDetail(config, shot, profile.id)
      assert(combined.includes('（急切）开始。（语速缓慢，人物的情绪是虚弱、开心）接着说。') && !combined.includes('语速极快'), 'visibility or tone did not apply per dialogue')
      assert(combined.includes('分镜1：') === (mode === 'precise'), 'duration labels no longer depend on mode')
      assert(outputShotTiming(shot).totalTenths === total && composePrompt(config, shot, profile.id).endsWith(combined), 'settings changed timing or the full output')
    }
    configs[0].tonePresets = undefined
    configs[1].showSpeechRate = false
    configs[1].toneText = '[克制] /*轻声*/'
    shot.timingSegments = configs
    assert(composeShotDetail(config, shot, profile.id).includes('开始。（[克制] /*轻声*/）接着说。'), 'empty annotations or literal tone text were formatted incorrectly')
  })
  test('A stage direction immediately after a cue becomes editable tone in both timing modes', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    shot.text = '林晚： （轻声提醒） 说吧。（等她回应）\n林晚: (急切) 去吧。'
    shot.characters = [createCharacterConfig('林晚')]
    const cues = resolveTimingSegments(shot.text, ['林晚'], [], [])
    assert(cues.length === 2 && cues[0].sourceTone?.text === '轻声提醒' && cues[1].sourceTone?.text === '急切', 'source tones were not read')
    const [first, second] = cues.map(piece => piece.config)
    assert(first.kind === 'dialogue' && second.kind === 'dialogue', 'source tones changed the pieces')
    first.speechRate = 'slow'
    first.tonePresets = ['担忧']
    second.showSpeechRate = false
    second.toneText = ''
    shot.timingSegments = normalizeTimingSegments([first, second])
    for (const mode of ['ordinary', 'precise'] as const) {
      shot.timingDisplay = mode
      const detail = composeShotDetail(config, shot, profile.id)
      assert(detail.includes('（语速缓慢，轻声提醒担忧）说吧。（等她回应）'), 'source tone or later parentheses were merged incorrectly')
      assert(detail.includes('去吧。') && !detail.includes('急切'), 'clearing a tone did not survive normalization')
    }
    assert(shot.text.includes('（轻声提醒）') && shot.text.includes('(急切)'), 'source text was changed')
  })
  test('Legacy marked dialogue reads tone before its saved spoken range', () => {
    const text = '停下脚步。林晚：（轻声）  回家吧。'
    const from = text.indexOf('回家吧')
    const blocks = [{ kind: 'dialogue' as const, from, to: text.length, speechRate: 'medium' as const }]
    const [action, dialogue] = resolveTimingSegments(text, [], [], blocks)
    assert(action.sourceText === '停下脚步。' && dialogue.dialoguePrefix === '林晚：', 'the tone was counted as an action')
    assert(dialogue.sourceTone?.text === '轻声' && dialogue.sourceTone.to === from && dialogue.start === from, 'the saved spoken range lost its tone')
    assert(text.slice(dialogue.sourceTone.from, dialogue.sourceTone.end) === '（轻声）', 'editing the bracket group would remove the following spaces')
  })
  test('Recommended action timing accepts fractional seconds alongside legacy per-shot settings', () => {
    const text = '开门。\n回头。'
    const timings = normalizeTimingSegments([
      { id: 'legacy', kind: 'action', sourceText: '开门。', mode: 'async', shotCount: 2, secondsPerShot: 3 },
      { id: 'edited', kind: 'action', sourceText: '回头。', mode: 'async', shotCount: 1, secondsPerShot: 0.5 },
    ])
    assert(analyzeTimingRange(text, [], timings).actionSeconds === 6.5, 'fractional seconds or legacy multiplication was lost')
  })
  test('Empty lines and comments do not gain time blocks on reload', () => {
    const shot = createShot()
    shot.text = '开门。\n/*备注*/\n'
    Object.assign(shot, normalizeShotTimeSettings(shot, [{ lineStart: shot.text.length, tenths: 10 }]))
    assert(shot.timingDisplay === 'ordinary' && outputShotTiming(shot).rows.length === 1, 'an empty line or comment gained a time block')
  })
  test('Camera settings prefix the right rows and survive loading without changing timing mode', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    shot.text = '她抬头。\n他推开门。\n风吹进来。'
    const second = shot.text.indexOf('他')
    const third = shot.text.indexOf('风')
    shot.timingDisplay = undefined
    Object.assign(shot, normalizeShotTimeSettings(shot, [
      { lineStart: 0, camera: { scale: ' 中景 ', movement: '镜头静止', composition: '双人同框', angle: '正面', text: '稳定构图[保留原字]。' } },
      { lineStart: second, camera: { movement: '手持拍摄', angle: ' 俯拍 ' } },
      { lineStart: third, camera: { scale: 7 } },
    ]))
    assert(shot.timingDisplay === 'ordinary' && shot.precisionTiming?.length === 2, 'loading camera-only rows changed the mode or kept empty settings')
    const timing = outputShotTiming(shot)
    assert(precisionTimingLabel(timing.rows[0]) === '分镜1：（2.0秒。中景，双人同框，正面，镜头静止，稳定构图[保留原字]。）', 'label did not render camera settings in order with a single period')
    const ordinary = composeShotDetail(config, shot, profile.id)
    assert(precisionTimingLabel(timing.rows[1]) === '分镜2：（2.0秒。俯拍，手持拍摄。）', 'label did not place the angle before movement')
    assert(ordinary.includes('（中景，双人同框，正面，镜头静止，稳定构图[保留原字]。）她抬头。\n（俯拍，手持拍摄。）他推开门。\n风吹进来。'), 'ordinary output did not preserve camera settings in order')
    shot.timingDisplay = 'precise'
    const precise = composeShotDetail(config, shot, profile.id)
    assert(precise.includes('分镜1：（2.0秒。中景，双人同框，正面，镜头静止，稳定构图[保留原字]。）她抬头。') && precise.includes('分镜2：（2.0秒。俯拍，手持拍摄。）他推开门。'), 'precise output did not include both labels')
    assert(outputShotTiming(shot).totalTenths === 60 && composePrompt(config, shot, profile.id).endsWith(precise), 'camera settings changed timing or copying')
    shot.precisionTiming[1].hidden = true
    assert(!composeShotDetail(config, shot, profile.id).includes('手持拍摄') && shot.precisionTiming[1].camera?.movement === '手持拍摄', 'hiding the time block did not retain its settings')
  })
  test('Inserted preset lines keep their timing groups and voice-only recognition under either SD limit', () => {
    const shot = createShot()
    const preset = '甲：入场。\n甲VO：等一下。'
    shot.text = `走进房间。\n${preset}\n${preset}`
    const first = shot.text.indexOf(preset)
    const second = shot.text.lastIndexOf(preset)
    shot.inlineBlocks = normalizeShotInlineBlocks([
      { kind: 'preset-timing', from: first, to: first + preset.length },
      { kind: 'preset-timing', from: second, to: second + preset.length },
    ], shot.text)
    shot.precisionTiming = [{ lineStart: first, hidden: true }, { lineStart: second, hidden: true }]
    const segments = resolveTimingSegments(shot.text, ['甲', '甲VO'], [], shot.inlineBlocks)
    assert(segments.map(piece => piece.kind).join() === 'action,action,dialogue,action,dialogue', 'project speakers changed the preset classification')
    assert(segments.filter(piece => piece.kind === 'dialogue').every(piece => piece.voiceCue?.marker === 'VO'), 'preset VO was lost when the project had a matching name')
    shot.timingSegments = segments.map(piece => piece.config.kind === 'dialogue'
      ? { ...piece.config, durationTenths: 80 } : { ...piece.config, secondsPerShot: 8 })
    for (const thirtySecondMode of [false, true]) {
      const result = outputShotTiming({ ...shot, thirtySecondMode }, resolveTimingSegments(shot.text, ['甲', '甲VO'], shot.timingSegments, shot.inlineBlocks))
      assert(result.rows.map(row => row.requestedTenths).join() === '80,80,80,80,80', 'a hidden preset line merged into another copy or lost its original time')
      assert(result.requestedTenths === 400 && result.totalTenths === (thirtySecondMode ? 300 : 150), 'preset duration did not participate in the SD cap')
    }
  })
  test('Saved camera movement presets load under their new names', () => {
    const shot = createShot()
    shot.text = '开门。\n回头。'
    Object.assign(shot, normalizeShotTimeSettings(shot, [
      { lineStart: 0, camera: { movement: '固定镜头', text: '固定镜头是她的习惯。' } },
      { lineStart: shot.text.indexOf('回头'), camera: { movement: '跟拍拍摄' } },
    ]))
    const rows = outputShotTiming(shot).rows
    assert(rows[0].camera?.movement === '镜头静止' && rows[1].camera?.movement === '跟随拍摄', 'old movement presets were not migrated')
    assert(rows[0].camera?.text === '固定镜头是她的习惯。', 'camera note changed when migrating the preset')
  })
  test('Standalone detail equals the full prompt section with the chosen profile and first-frame timing', () => {
    const shot = createShot()
    shot.text = '/*房间全景*/\n程鹏OS：别动。\n手机VO：收到。'
    const profile = config.prompt.profiles[1]
    profile.shotPrefix = '专用方案前缀'
    for (const firstFrameMode of [false, true]) {
      shot.firstFrameMode = firstFrameMode
      const detail = composeShotDetail(config, shot, profile.id, 12)
      assert(composePrompt(config, shot, profile.id, 12).endsWith(`三、分镜详情\n${detail}`), 'shared detail differs from full prompt section')
      assert(detail.includes('专用方案前缀') && detail.includes('程鹏OS（使用@的音色，语速正常，嘴巴紧闭）：'), 'profile prefix or formatting missing')
      assert(detail.includes('持续0.5秒，远景，') === firstFrameMode, 'first-frame output mismatch')
      assert(!detail.startsWith('三、分镜详情'), 'detail contains section heading')
    }
  })
  test('Empty details and first-frame placeholders use the same composition as the full prompt', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    assert(composeShotDetail(config, shot, profile.id) === '', 'empty detail not empty')
    shot.firstFrameMode = true
    const detail = composeShotDetail(config, shot, profile.id, 8)
    assert(detail === '持续0.5秒，远景， [场景.png] ', 'placeholder composition wrong')
    assert(composePrompt(config, shot, profile.id, 8).endsWith(`三、分镜详情\n${detail}`), 'empty first-frame detail differs')
  })
  test('Full prompt resolves position, appearance and voice references while retaining unrelated at signs', () => {
    const shot = createShot()
    shot.usePositionReference = true
    shot.characters = [createCharacterConfig('温妤', true)]
    shot.text = 'AAA@，BBB。\nCCC，[DDD]。\n温妤OS（坚定）：继续。\n温妤VO：回应。\n温妤手机VO：收到。\nVO：旁白。\n手机VO：未知来电。'
    const assets = [createCharacterAsset('温妤')]
    const profile = config.prompt.profiles[0]
    profile.basePrefix = '自填@与[预设]。'
    const original = shot.text
    const full = composePrompt(config, shot, profile.id, 12, assets, '20-6')
    assert(full.includes('多角色位置参考 [20-6.png] （仅参考图中角色'), 'position reference not resolved')
    assert(full.includes('温妤的妆造是 [温妤.png] ，音色是 [温妤.mp3] 。'), 'character references wrong')
    assert(full.includes('温妤OS（使用[温妤.mp3]的音色，语速正常，坚定，嘴巴紧闭）：'), 'OS voice not resolved')
    assert(full.includes('温妤VO（使用[温妤.mp3]的音色，语速正常）：') && full.includes('温妤手机传来的VO（使用[温妤.mp3]的音色，语速正常）：'), 'named VO or phone voice not resolved')
    assert(full.includes('\nVO（使用@的音色，语速正常）：旁白。') && full.includes('\n手机传来的VO（使用@的音色，语速正常）：未知来电。'), 'unknown speaker was inferred')
    assert(full.includes('AAA@，BBB。') && full.includes('自填@与 [预设.png] 。'), 'unrelated at signs changed')
    assert(full.includes('CCC，DDD [DDD.png] 。'), 'manual brackets not expanded and spaced')
    assert(full.endsWith(`三、分镜详情\n${composeShotDetail(config, shot, profile.id, 12, assets)}`), 'detail copy and full prompt differ')
    assert(shot.text === original, 'source mutated')
  })
  test('VO voice selection overrides the speaker while OS follows its own voice and closes the mouth', () => {
    const shot = createShot()
    const main = createCharacterAsset('林晚')
    const vo = createCharacterAsset('齐远')
    shot.characters = [createCharacterConfig(main.name, true)]
    shot.text = '林晚os：（紧张、好奇）别动。\n林晚vo（安抚）：放心。\n手机vo：收到。'
    shot.timingSegments = reconcileTimingSegments(shot.text, [main.name], []).map(segment => ({ ...segment, speechRate: 'slow', voiceCharacterId: vo.id }))
    assert(normalizeTimingSegments(shot.timingSegments)[1].kind === 'dialogue', 'VO timing cannot be restored')
    const original = shot.text
    for (const mode of ['ordinary', 'precise'] as const) {
      shot.timingDisplay = mode
      const detail = composeShotDetail(config, shot, undefined, undefined, [main, vo])
      assert(detail.includes('林晚OS（使用[林晚.mp3]的音色，语速缓慢，紧张、好奇，嘴巴紧闭）：别动。'), 'OS used an override or put annotations in separate brackets')
      assert(detail.includes('林晚VO（使用[齐远.mp3]的音色，语速缓慢，安抚）：放心。'), 'VO lost its own voice choice or tone')
      assert(detail.includes('手机传来的VO（使用[齐远.mp3]的音色，语速缓慢）：收到。'), 'phone VO lost its selected voice')
      assert(shot.text === original, 'voice output rewrote the script')
    }
    const noChoice = composeShotDetail(config, shot, undefined, undefined, [main])
    assert(noChoice.includes('林晚VO（使用[林晚.mp3]的音色') && noChoice.includes('手机传来的VO（使用@的音色'), 'missing voice asset did not fall back')
  })
  test('Reference spacing preserves existing spaces and line breaks without accumulating spaces', () => {
    const shot = createShot()
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    shot.text = 'A[X]， [Y] 。\n[Z]\n[U][V]'
    const result = composeShotDetail(config, shot, profile.id)
    assert(result === 'AX [X.png] ， Y [Y.png] 。\nZ [Z.png] \nU [U.png] V [V.png] ', `spacing wrong: ${JSON.stringify(result)}`)
    assert(composeShotDetail(config, shot, profile.id) === result, 'spacing accumulates across renders')
    shot.text = '温妤\nOS：独立。\nVO：旁白。'
    assert(composeShotDetail(config, shot, profile.id, 12, [createCharacterAsset('温妤')]).includes('OS（使用@的音色，语速正常，嘴巴紧闭）：'), 'speaker leaked across lines')
  })
  test('Blank first frames use the scene reference independently of positioning', () => {
    const shot = createShot()
    shot.usePositionReference = true
    shot.firstFrameMode = true
    shot.scenes[0].name = '医院'
    shot.scenes[0].time = '白天'
    const profile = config.prompt.profiles[0]
    profile.shotPrefix = ''
    for (const text of ['\nVO：旁白。', '/* */\nVO：旁白。', '/*@*/\nVO：旁白。']) {
      shot.text = text
      const full = composePrompt(config, shot, profile.id, 8, [], '20-6')
      const detail = composeShotDetail(config, shot, profile.id, 8, [], '20-6')
      assert(full.includes('多角色位置参考 [20-6.png] '), 'position reference wrong')
      assert(detail.startsWith('持续0.5秒，远景， [白天·医院.png] \n'), 'first-frame scene not resolved')
      assert(full.endsWith(`三、分镜详情\n${detail}`), 'detail copy differs from full prompt')
      assert(shot.text === text, 'source changed')
    }
    shot.text = '自定义首帧@\n正文@'
    assert(composeShotDetail(config, shot, profile.id, 8, [], '20-6').includes('自定义首帧@'), 'custom first-frame content changed')
    shot.firstFrameMode = false
    assert(composeShotDetail(config, shot, profile.id, 8, [], '20-6') === '自定义首帧@\n正文@', 'disabled first-frame mode lost the original body')
  })
  test('Possessive manual references shorten only the visible name in both reference modes', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.shotPrefix = ''
    const shot = createShot()
    const examples = [
      ['[aa的bb]', 'bb [aa的bb.png] '],
      ['[林晚的红色的包]', '包 [林晚的红色的包.png] '],
      ['[林晚的手表.png]', '手表 [林晚的手表.png] '],
      ['[林晚的声音.mp3]', '声音 [林晚的声音.mp3] '],
      ['[林晚的声音.]', '声音 [林晚的声音.mp3] '],
      ['音色参考[林晚的声音]', '音色参考声音 [林晚的声音.mp3] '],
      ['音色是 [林晚的声音.MP3]', '音色是 声音 [林晚的声音.MP3] '],
      ['AA[林晚的手表]，DD。', 'AA手表 [林晚的手表.png] ，DD。'],
      ['[ aa 的 bb ]', 'bb [aa 的 bb.png] '],
    ]
    for (const mode of ['basic', 'detailed'] as const) {
      for (const [text, expected] of examples) {
        shot.text = text
        const detail = composeShotDetail(local, shot, profile.id, 8, [], undefined, mode)
        assert(detail === expected, `${mode} ${text}: ${JSON.stringify(detail)}`)
        assert(composePrompt(local, shot, profile.id, 8, [], undefined, mode).endsWith(`三、分镜详情\n${detail}`), 'full and detail outputs differ')
        assert(shot.text === text, 'source text changed')
        assert(composeShotDetail(local, shot, profile.id, 8, [], undefined, mode) === detail, 'repeated rendering changed output')
      }
    }
  })
  test('Other names and multiple references keep existing expansion and spacing rules', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.shotPrefix = ''
    const shot = createShot()
    shot.text = '[手表][林晚的包]\n[的包]，[林晚的]，[林晚的.png]，[ ]'
    assert(composeShotDetail(local, shot, profile.id) === '手表 [手表.png] 包 [林晚的包.png] \n的包 [的包.png] ，林晚的 [林晚的.png] ，林晚的.png [林晚的.png] ， [ ] ', 'ordinary or incomplete possessive names changed')
  })
  test('Reference prefix visibility survives normalization and stays specific to each occurrence', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.shotPrefix = ''
    const shot = createShot()
    const reference = '[林晚的包]'
    shot.text = `放下${reference}，再打开${reference}。[普通方括号]`
    shot.inlineBlocks = normalizeShotInlineBlocks(shotReferenceRanges(shot.text).slice(0, 2).map(({ from, to }, index) => ({
      kind: 'reference', from, to, showPrefix: Boolean(index),
    })), shot.text)
    for (const mode of ['basic', 'detailed'] as const) {
      const detail = composeShotDetail(local, shot, profile.id, undefined, [], undefined, mode)
      assert(detail === '放下 [林晚的包.png] ，再打开包 [林晚的包.png] 。[普通方括号]', detail)
      assert(composePrompt(local, shot, profile.id, 8, [], undefined, mode).endsWith(`三、分镜详情\n${detail}`), 'full and detail outputs differ')
    }
    assert(protectLiteralShotReferences(shot.text, shot.inlineBlocks).includes(reference), 'asset detection lost the original reference')
    assert(shotReferenceRanges(shot.text, shot.inlineBlocks).length === 2, 'asset occurrence count changed')
  })
  test('Hidden reference prefixes stay hidden in first-frame suffixes and timed lines', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.shotPrefix = ''
    const shot = createShot()
    shot.firstFrameMode = true
    shot.text = '抬头。[林晚的首帧图]\n举起[林晚的包]。\n/*[林晚的注释]*/'
    shot.inlineBlocks = shotReferenceRanges(shot.text).map(({ from, to }) => ({ kind: 'reference', from, to, showPrefix: false }))
    shot.timingDisplay = 'precise'
    const detail = composeShotDetail(local, shot, profile.id)
    assert(detail.includes('抬头。 [林晚的首帧图.png] \n分镜2：（2.0秒。）举起 [林晚的包.png] 。'), detail)
    assert(!detail.includes('注释'), detail)
  })
  test('First-frame manual references shorten while comments remain excluded', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.shotPrefix = ''
    const shot = createShot()
    shot.text = '[林晚的首帧图]\n[林晚的包]/*[林晚的注释]*/'
    shot.firstFrameMode = true
    const detail = composeShotDetail(local, shot, profile.id, 8)
    assert(detail.includes('首帧图 [林晚的首帧图.png] ') && detail.endsWith('包 [林晚的包.png] '), 'first-frame references not shortened')
    assert(!detail.includes('注释'), 'comment leaked into output')
    shot.firstFrameMode = false
    assert(composeShotDetail(local, shot, profile.id) === '首帧图 [林晚的首帧图.png] \n包 [林晚的包.png] ', 'inactive first-frame content was lost')
  })
  test('Automatic references and manual references outside shot text remain unchanged', () => {
    const local = structuredClone(config)
    const profile = local.prompt.profiles[0]
    profile.basePrefix = '全局 [剧组的背景]'
    profile.shotPrefix = '前缀 [剧组的前缀]'
    const shot = createShot()
    shot.characters = [{ ...createCharacterConfig('林晚的妈妈', true), statusText: '[林晚的状态]' }]
    shot.scenes[0].name = '医院'
    shot.scenes[0].statusText = '[林晚的场景]'
    shot.text = '[林晚的包]'
    const asset = createCharacterAsset('林晚的妈妈', '[林晚的手表]', '[林晚的声音]')
    asset.appearanceDescriptionEnabled = true
    asset.voiceDescriptionEnabled = true
    const full = composePrompt(local, shot, profile.id, 8, [asset], '1-1-1', 'detailed')
    assert(full.includes('全局 [剧组的背景.png] ') && full.includes('前缀 [剧组的前缀.png] '), 'global profile references changed')
    assert(full.includes('林晚的妈妈的妆造是 [林晚的妈妈.png] '), 'automatic appearance reference changed')
    for (const name of ['手表', '声音', '状态', '场景']) {
      assert(full.includes(` [林晚的${name}.png] `) && !full.includes(`${name} [林晚的${name}.png] `), `reference outside shot text changed: ${name}`)
    }
    assert(full.endsWith('包 [林晚的包.png] '), 'shot text reference not simplified')
  })
  return { passed: results.filter((result) => result.passed).length, total: results.length, results }
}
