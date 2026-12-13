import { normalizeGlobalConfig } from '../src/config'
import { createEpisode, createInitialState, createShot } from '../src/defaults'
import { assembleDataFiles, buildDataFiles, groupFilePath, parseDataFile } from '../src/dataFiles'
import { normalizeSplitScriptText, organizeScriptText, splitBatchShotText } from '../src/episodeScript'
import { normalizeAppState } from '../src/stateNormalization'
import { LocalRepository } from '../src/storage'
import { downloadDataFiles, uploadDataFiles } from '../src/webdavSync'
import { testDatabaseName } from './indexeddb-helper'
import { MemoryStorage } from './point-ledger'
import { MockDav } from './storage-webdav'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

export async function runEpisodeScriptTests() {
  const config = normalizeGlobalConfig(await (await fetch('/config/default-config.json')).json())!
  const results: { name: string; passed: boolean; error?: string }[] = []
  async function test(name: string, action: () => void | Promise<void>) {
    try { await action(); results.push({ name, passed: true }) }
    catch (error) { results.push({ name, passed: false, error: String(error) }) }
  }
  await test('Script formatting preserves shot remarks and normalizes screenplay text for both editors', () => {
    const text = '　△ 林晚: 你好...... \r\n\r\n▲转身\t\r\n--- #△ 保留...#\r\n　宋绪:　嗯...'
    assert(organizeScriptText(text) === '林晚： 你好…\n转身\n--- #△ 保留...#\n宋绪：嗯…', 'formatting or protected remark changed')
    assert(organizeScriptText('第一段 === 第二段---第三段') === '第一段\n===\n第二段\n---\n第三段', 'unit and shot separators changed')
  })
  await test('Shared quick splitter retains remarks and ignores empty separators', () => {
    const segments = splitBatchShotText('第一镜\r\n--- #近景#\r\n第二镜\n---\n---\n===\n第三镜')
    assert(segments.length === 3 && segments[1].text === '第二镜' && segments[1].remark === '近景', 'shot delimiters or remarks changed')
    assert(segments.map(shot => shot.unitNumber).join() === '1,1,2', 'legacy unit delimiters changed')
    assert(splitBatchShotText(' \n---\n').length === 0, 'empty separators created shots')
  })
  await test('New episodes have an original script and an uninitialized split script', () => {
    const episode = createEpisode()
    assert(episode.scriptText === '' && episode.splitScriptText === null, 'unexpected defaults')
    assert(normalizeSplitScriptText(undefined, episode.shots) === null, 'blank placeholder initialized a script')
    assert(episode.extractedDialogueText === null, 'dialogue should start uninitialized')
  })
  await test('Legacy migration preserves original text and derives split text from actual shots', () => {
    const state = createInitialState(config)
    const episode = state.episodes[0]
    episode.scriptText = '原始剧本，与实际分镜不同'
    episode.shots = [
      { ...createShot(), content: ['第一镜'], remark: '备注', durationLimitSeconds: 15 },
      { ...createShot(3), content: ['第二镜'], durationLimitSeconds: 30 },
    ]
    delete (episode as Partial<typeof episode>).splitScriptText
    const before = JSON.stringify(episode.shots)
    const migrated = normalizeAppState(state, config).episodes[0]
    assert(migrated.scriptText === episode.scriptText, 'original overwritten')
    assert(migrated.splitScriptText === '--- #备注#\n第一镜\n===\n---\n第二镜', 'shot fields lost or mixed delimiters serialized')
    assert(migrated.shots[0].durationLimitSeconds === 15 && migrated.shots[1].durationLimitSeconds === 30 && !('thirtySecondMode' in migrated.shots[0]), 'loading changed confirmed shot duration limits')
    assert(JSON.stringify(episode.shots) === before, 'migration mutated its input')
  })
  await test('Legacy episodes with only blank shots do not split their original during loading', () => {
    const state = createInitialState(config)
    state.episodes[0].scriptText = '尚未拆分的原始剧本'
    delete (state.episodes[0] as Partial<typeof state.episodes[0]>).splitScriptText
    delete (state.episodes[0] as Partial<typeof state.episodes[0]>).extractedDialogueText
    const migrated = normalizeAppState(state, config).episodes[0]
    assert(migrated.splitScriptText === null && migrated.shots[0].content.join('') === '', 'load applied original to shots')
    assert(migrated.extractedDialogueText === null, 'legacy dialogue should start uninitialized')
  })
  await test('Saved split drafts remain independent from confirmed shots and retain exact spacing', () => {
    const state = createInitialState(config)
    const episode = state.episodes[0]
    episode.scriptText = '原始剧本'
    episode.splitScriptText = '\n---\n尚未确认的拆分草稿\n\n'
    episode.shots[0].content = ['此前确认的实际分镜']
    const migrated = normalizeAppState(state, config).episodes[0]
    assert(migrated.splitScriptText === episode.splitScriptText, 'draft reformatted or overwritten by actual shots')
    assert(migrated.shots[0].content.join('') === episode.shots[0].content.join('') && migrated.scriptText === episode.scriptText, 'normalization applied pending draft')
  })
  await test('Legacy separator lines become ordinary separators without changing original text or literal plus signs', () => {
    const state = createInitialState(config), episode = state.episodes[0]
    const draft = '  +++ #备注#\r\n第一镜\r\n+++\r\n第二镜\n文字A+++B\n+++普通正文'
    episode.scriptText = draft
    episode.splitScriptText = draft
    episode.shots[0].content = ['已确认正文']
    episode.shots[0].durationLimitSeconds = 15
    const loaded = normalizeAppState(state, config).episodes[0]
    assert(loaded.splitScriptText === '  --- #备注#\r\n第一镜\r\n---\r\n第二镜\n文字A+++B\n+++普通正文', 'legacy separator or literal plus signs changed incorrectly')
    assert(loaded.scriptText === draft && loaded.shots[0].content.join('') === '已确认正文' && loaded.shots[0].durationLimitSeconds === 15, 'draft migration rewrote original text or confirmed shots')
  })
  await test('Intentionally empty split scripts remain empty even with confirmed shots', () => {
    const state = createInitialState(config)
    state.episodes[0].scriptText = '原始剧本'
    state.episodes[0].splitScriptText = ''
    state.episodes[0].shots[0].content = ['已确认正文']
    const migrated = normalizeAppState(state, config).episodes[0]
    assert(migrated.splitScriptText === '' && migrated.shots[0].content.join('') === '已确认正文', 'empty draft regenerated')
  })
  await test('Data-file JSON validates and retains the optional split field independently', () => {
    const state = createInitialState(config)
    state.episodes[0].scriptText = '原始剧本'
    state.episodes[0].splitScriptText = '---\n拆分草稿'
    state.episodes[0].shots[0].content = ['已确认正文']
    state.episodes[0].extractedDialogueText = '\n第一句\n\n第二句\n'
    const files = new Map([...buildDataFiles(state)].map(([path, file]) => [path, parseDataFile(JSON.stringify(file), path)]))
    const loaded = assembleDataFiles(files, state).episodes[0]
    assert(loaded.scriptText === '原始剧本' && loaded.splitScriptText === '---\n拆分草稿' && loaded.shots[0].content.join('') === '已确认正文', 'JSON roundtrip conflated data')
    assert(loaded.extractedDialogueText === '\n第一句\n\n第二句\n', 'JSON lost dialogue line breaks')
    const path = groupFilePath(state.episodeGroups[0].id)
    const invalid = JSON.parse(JSON.stringify(files.get(path)))
    invalid.episodes[0].splitScriptText = 42
    let rejected = false
    try { parseDataFile(JSON.stringify(invalid), path) } catch { rejected = true }
    assert(rejected, 'invalid split field accepted')
    invalid.episodes[0].splitScriptText = null
    invalid.episodes[0].extractedDialogueText = 42
    rejected = false
    try { parseDataFile(JSON.stringify(invalid), path) } catch { rejected = true }
    assert(rejected, 'invalid dialogue field accepted')
  })
  await test('IndexedDB reload retains original, pending split draft, and confirmed shots', async () => {
    const repository = new LocalRepository(new MemoryStorage(), testDatabaseName())
    try {
      const state = createInitialState(config)
      state.episodes[0].scriptText = '原始剧本'
      state.episodes[0].splitScriptText = '+++\n拆分草稿'
      state.episodes[0].shots[0].content = ['已确认正文']
      state.episodes[0].extractedDialogueText = '\n第一句\n\n第二句\n'
      await repository.save(state)
      let loaded = await repository.load(config)
      assert(loaded.episodes[0].scriptText === '原始剧本' && loaded.episodes[0].splitScriptText === '---\n拆分草稿' && loaded.episodes[0].shots[0].content.join('') === '已确认正文', 'reload applied or lost draft')
      assert(loaded.episodes[0].extractedDialogueText === '\n第一句\n\n第二句\n', 'IndexedDB lost dialogue line breaks')
      loaded.episodes[0].splitScriptText = ''
      await repository.save(loaded)
      loaded = await repository.load(config)
      assert(loaded.episodes[0].splitScriptText === '' && loaded.episodes[0].shots[0].content.join('') === '已确认正文', 'empty draft not retained')
    } finally { repository.close() }
  })
  await test('WebDAV roundtrip retains original, pending draft and confirmed shots', async () => {
    const repository = new LocalRepository(new MemoryStorage(), testDatabaseName())
    try {
      const state = createInitialState(config)
      state.episodes[0].scriptText = '原始剧本'
      state.episodes[0].splitScriptText = '---\n拆分草稿'
      state.episodes[0].shots[0].content = ['已确认正文']
      state.episodes[0].extractedDialogueText = '\n第一句\n\n第二句\n'
      const dav = new MockDav()
      const result = await uploadDataFiles(dav.client(), buildDataFiles(state), {
        repository, identity: 'episode-script-test', confirmOverwrite: async () => true,
        confirmDelete: async () => true, isGroupPresent: path => path === groupFilePath(state.episodeGroups[0].id),
      })
      assert(result.complete, 'upload failed')
      const downloaded = await downloadDataFiles(dav.client())
      const episode = assembleDataFiles(downloaded.files, state).episodes[0]
      assert(episode.scriptText === '原始剧本' && episode.splitScriptText === '---\n拆分草稿' && episode.shots[0].content.join('') === '已确认正文', 'WebDAV conflated script data')
      assert(episode.extractedDialogueText === '\n第一句\n\n第二句\n', 'WebDAV lost dialogue line breaks')
    } finally { repository.close() }
  })
  return { passed: results.filter((result) => result.passed).length, total: results.length, results }
}
