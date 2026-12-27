import { reconcileProjects } from '../src/projectMerge'
import { projectDocument, shotText } from '../src/shotDocument'
import { buildDataFiles, canonicalJson, groupFilePath, mergeDownloadedFiles, parseDataFile } from '../src/dataFiles'
import { APP_VERSION, createCharacterAsset, createCharacterConfig, createEpisode, createEpisodeGroup, createInitialState, createSceneConfig, createShotDetail, STORAGE_KEY } from '../src/defaults'
import { cloneGlobalConfig, mergeGlobalConfigs, normalizeGlobalConfig } from '../src/config'
import { SCRIPT_BACKUP_KEY, LocalRepository, STORE_PREFIX, readSyncTarget, updateSyncTarget } from '../src/storage'
import { WebDavClient, parseWebDavListing, type WebDavSettings } from '../src/webdav'
import { acceptDownloadedFiles, downloadDataFiles, uploadDataFiles, type UploadOptions } from '../src/webdavSync'
import type { AppState, GlobalConfig } from '../src/types'
import { normalizeAppState } from '../src/stateNormalization'
import { normalizeGroupResults, pendingGroupResults } from '../src/groupResults'
import { resolveShotColors } from '../src/shotAppearance'
import { selectShotVersion, shotDetails, shotDetailFields } from '../src/shotVersions'
import { databaseRecords, recordingDatabase, testDatabaseName } from './indexeddb-helper'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}
async function rejects(action: () => unknown | Promise<unknown>, message: string) {
  let failed = false
  try { await action() } catch { failed = true }
  assert(failed, message)
}
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

class MemoryStorage implements Storage {
  data = new Map<string, string>()
  writes: string[] = []
  failOnce = ''
  get length() { return this.data.size }
  key(index: number) { return [...this.data.keys()][index] ?? null }
  getItem(key: string) { return this.data.get(key) ?? null }
  removeItem(key: string) { this.data.delete(key) }
  clear() { this.data.clear() }
  setItem(key: string, value: string) {
    if (key === this.failOnce) { this.failOnce = ''; throw new DOMException('Quota exceeded', 'QuotaExceededError') }
    this.writes.push(key)
    this.data.set(key, value)
  }
}

const settings: WebDavSettings = {
  baseUrl: 'http://localhost/dav/scripts/', username: 'test', password: 'test',
  lastSyncedAt: null,
}
const identity = 'test-target'
export class MockDav {
  files = new Map<string, { text: string; etag: string }>()
  collections = new Set([''])
  calls: { method: string; path: string; headers: Headers }[] = []
  errors = new Map<string, number>()
  withEtag = true
  version = 0
  hook?: (method: string, path: string) => void
  set(path: string, text: string) { this.files.set(path, { text, etag: `"v${++this.version}"` }) }
  request: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const path = url.pathname.slice('/dav/scripts/'.length)
    const method = init.method ?? 'GET'
    const headers = new Headers(init.headers)
    this.calls.push({ method, path, headers })
    this.hook?.(method, path)
    const error = this.errors.get(`${method}:${path}`)
    if (error) return new Response(null, { status: error })
    const file = this.files.get(path)
    if (method === 'GET') return file
      ? new Response(file.text, { headers: this.withEtag ? { etag: file.etag } : {} })
      : new Response(null, { status: 404 })
    if (method === 'MKCOL') {
      this.collections.add(path)
      return new Response(null, { status: 201 })
    }
    if (method === 'PROPFIND') {
      if (!this.collections.has(path)) return new Response(null, { status: 404 })
      const entries: [string, boolean][] = [[path, true]]
      if (headers.get('Depth') === '1') {
        for (const name of this.collections) if (name !== path && name.startsWith(path) && !name.slice(path.length).replace(/\/$/, '').includes('/')) entries.push([name, true])
        for (const name of this.files.keys()) if (name.startsWith(path) && !name.slice(path.length).includes('/')) entries.push([name, false])
      }
      const xml = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${entries.map(([name, collection]) => `<d:response><d:href>/dav/scripts/${name}</d:href><d:propstat><d:prop><d:resourcetype>${collection ? '<d:collection/>' : ''}</d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`
      return new Response(xml, { status: 207 })
    }
    if (headers.get('If-None-Match') === '*' && file) return new Response(null, { status: 412 })
    if (headers.has('If-Match') && headers.get('If-Match') !== file?.etag) return new Response(null, { status: 412 })
    if (method === 'PUT') {
      this.set(path, String(init.body))
      return new Response(null, { status: 201, headers: this.withEtag ? { etag: this.files.get(path)!.etag } : {} })
    }
    if (method === 'DELETE') { this.files.delete(path); return new Response(null, { status: 204 }) }
    return new Response(null, { status: 405 })
  }
  client() { return new WebDavClient(settings, this.request) }
}

export async function runTests() {
  const config = normalizeGlobalConfig(await (await fetch('/config/default-config.json')).json())!
  assert(config, 'default config')
  const results: { name: string; passed: boolean; error?: string }[] = []
  const test = async (name: string, action: () => unknown | Promise<unknown>) => {
    try { await action(); results.push({ name, passed: true }) }
    catch (error) { results.push({ name, passed: false, error: error instanceof Error ? error.stack : String(error) }) }
  }
  await test('Old JSON copies and cloud projects match despite regenerated IDs', async () => {
    const cloud = createInitialState(config)
    const local = createInitialState(config)
    const next = mergeDownloadedFiles(local, buildDataFiles(cloud))
    const id = cloud.episodeGroups[0].id
    const ok = await reconcileProjects(next, new Map([[id, '云端']]), async () => { throw Error('unexpected conflict') })
    assert(ok && next.episodeGroups.length === 1 && next.episodeGroups[0].id === id, 'cloud identity not preserved')
    assert(next.activeEpisodeId === cloud.episodes[0].id && next.episodes.length === 1, 'episode identity not restored')
  })
  await test('Project conflicts can cancel or preserve both versions without sharing episode IDs', async () => {
    const local = createInitialState(config)
    const incoming = structuredClone(local)
    incoming.episodes[0].scriptText = 'changed'
    assert(!await reconcileProjects(local, new Map(), async () => null, incoming), 'cancellation ignored')
    assert(local.episodeGroups.length === 1 && !local.episodes[0].scriptText, 'cancel changed state')
    await reconcileProjects(local, new Map(), async () => 'both', incoming)
    assert(new Set(local.episodes.map(ep => ep.id)).size === 2, 'duplicate episode IDs')
    assert(new Set(local.episodes.map(ep => ep.shots[0].detailVersions[0].id)).size === 2, 'duplicate version IDs')
    assert(local.episodes.every(ep => local.episodeGroups.some(g => g.id === ep.groupId)), 'broken membership')
  })
  async function fixture() {
    const state = createInitialState(config)
    const a = createEpisodeGroup(config.prompt.profiles[0].id)
    const b = createEpisodeGroup(config.prompt.profiles[1].id)
    a.title = 'Group A'; b.title = 'Group B'; b.archived = true
    state.episodeGroups = [a, b]
    state.episodes = [createEpisode(1), createEpisode(2), createEpisode(3)]
    state.episodes[0].groupId = a.id
    state.episodes[1].groupId = b.id
    state.activeEpisodeId = state.episodes[0].id
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    const database = recordingDatabase()
    const repository = new LocalRepository(storage, testDatabaseName(), database.factory)
    const loaded = await repository.load(config)
    loaded.episodes.sort((a, b) => state.episodes.findIndex(episode => episode.id === a.id) - state.episodes.findIndex(episode => episode.id === b.id))
    return { state: loaded, original: clone(state), storage, repository, database, a: groupFilePath(a.id), b: groupFilePath(b.id) }
  }
  function options(repository: LocalRepository, state: AppState, overrides: Partial<UploadOptions> = {}): UploadOptions {
    return { repository, identity, confirmOverwrite: async () => true, confirmDelete: async () => true,
      isGroupPresent: (path) => state.episodeGroups.some((group) => groupFilePath(group.id) === path), ...overrides }
  }
  const upload = (dav: MockDav, f: Awaited<ReturnType<typeof fixture>>, overrides: Partial<UploadOptions> = {}) =>
    uploadDataFiles(dav.client(), buildDataFiles(f.state), options(f.repository, f.state, overrides))

  await test('Custom and cleared shot colors survive settings downloads', () => {
    const state = createInitialState(config)
    const savedConfig = { ...config, appearance: { shotColors: { dialogue: '#FFECCE', 'character-with-voice': '#DBECFE', 'shot-block': '#AABBCC', 'manual-reference': null, 'note-text': null, selection: null, context: '#ebedf0', 'voice-marker': 'invalid' } } }
    state.globalConfig = normalizeGlobalConfig(savedConfig)!
    const colors = state.globalConfig.appearance.shotColors
    assert(canonicalJson(colors) === '{"character-with-voice":"#dbecfe","manual-reference":null,"note-text":null,"selection":null,"shot-block":"#aabbcc"}', 'saved colors were not normalized')
    const palette = resolveShotColors(colors)
    assert(palette['character-with-voice'] === '#dbecfe' && palette['editor-text'] === '#303133', 'default or custom color changed')
    assert(palette['manual-reference'] === 'transparent' && palette['note-text'] === 'inherit', 'cleared fill or text still has a color override')
    assert(palette.selection === 'Highlight' && palette['selection-text'] === 'HighlightText', 'cleared selection did not use system colors')

    const files = buildDataFiles(state)
    const settings = files.get('settings.json')!
    assert(settings.kind === 'settings', 'settings file missing')
    files.set('settings.json', parseDataFile(JSON.stringify(settings), 'settings.json'))
    const reloaded = mergeDownloadedFiles(createInitialState(config), files)
    assert(canonicalJson(reloaded.globalConfig.appearance.shotColors) === canonicalJson(colors), 'download discarded saved colors')

    const { appearance: _appearance, ...legacyConfig } = settings.globalConfig
    const legacy = parseDataFile(JSON.stringify({ ...settings, globalConfig: legacyConfig }), 'settings.json')
    const merged = mergeDownloadedFiles(reloaded, new Map([['settings.json', legacy]]))
    assert(canonicalJson(merged.globalConfig.appearance.shotColors) === canonicalJson(colors), 'old settings overwrote the local colors')
  })
  await test('Shot presets survive settings downloads and legacy settings preserve local presets', () => {
    const state = createInitialState(config)
    state.globalConfig.shotPresets = [
      { id: 'wide', title: '全景', content: [
        { type: 'shot', camera: { scale: '全景', movement: '缓慢推进' }, content: [' 全景。', { type: 'action', duration: 3.7, content: ['镜头缓慢推进。'] }] },
      ] },
      { id: 'close', title: '特写', content: ['切至手部特写。 '] },
    ]
    const settings = buildDataFiles(state).get('settings.json')!
    assert(settings.kind === 'settings', 'settings file missing')
    const { shotPresets, ...legacyConfig } = settings.globalConfig
    const restore = (globalConfig: typeof legacyConfig & { shotPresets?: typeof shotPresets }, local: AppState) => {
      const file = parseDataFile(JSON.stringify({ ...settings, globalConfig }), 'settings.json')
      return mergeDownloadedFiles(local, new Map([['settings.json', file]])).globalConfig.shotPresets
    }

    assert(canonicalJson(restore(settings.globalConfig, createInitialState(config))) === canonicalJson(shotPresets), 'download changed preset order or content')
    const withVisibility = { ...settings.globalConfig, shotPresets: shotPresets.map((preset, index) => ({ ...preset, showOnHome: index === 0 })) }
    assert(canonicalJson(restore(withVisibility, state)) === canonicalJson(shotPresets), 'legacy visibility removed a preset or survived normalization')
    assert(canonicalJson(restore(legacyConfig, state)) === canonicalJson(shotPresets), 'old settings overwrote local presets')
    assert(restore({ ...settings.globalConfig, shotPresets: [] }, state).length === 0, 'explicit empty list did not clear presets')
    const jsonBackup = JSON.parse(JSON.stringify({ globalConfigSnapshot: state.globalConfig }))
    assert(canonicalJson(normalizeGlobalConfig(jsonBackup.globalConfigSnapshot)?.shotPresets) === canonicalJson(shotPresets), 'single-file backup lost timing or camera settings')
  })
  await test('Camera presets retain defaults, saved order and intentional deletion across storage formats', () => {
    const state = createInitialState(config)
    state.globalConfig.shotCameraPresets = [
      { id: 'custom', name: '自定义', camera: { scale: '中近景', text: '跟随人物。' } },
      { id: 'reset', name: '清空镜头', camera: {} },
    ]
    const settings = buildDataFiles(state).get('settings.json')!
    assert(settings.kind === 'settings', 'settings file missing')
    const { shotCameraPresets, ...legacy } = settings.globalConfig
    const download = (globalConfig: typeof legacy & { shotCameraPresets?: typeof shotCameraPresets }, local: AppState) => {
      const file = parseDataFile(JSON.stringify({ ...settings, globalConfig }), 'settings.json')
      return mergeDownloadedFiles(local, new Map([['settings.json', file]])).globalConfig.shotCameraPresets
    }

    assert(normalizeGlobalConfig(legacy)?.shotCameraPresets.map(preset => preset.name).join() === '对话过肩,跟随入场,压迫逼近,隔物窥视,拉远收尾', 'old settings lost the built-in shortcuts')
    assert(canonicalJson(download(settings.globalConfig, createInitialState(config))) === canonicalJson(shotCameraPresets), 'download changed camera settings or order')
    assert(canonicalJson(download(legacy, state)) === canonicalJson(shotCameraPresets), 'old settings overwrote local camera presets')
    assert(download({ ...settings.globalConfig, shotCameraPresets: [] }, state).length === 0, 'an empty list restored removed defaults')
  })
  await test('Legacy downloads and snapshots restart from the applied script, ignoring all editor data', async () => {
    const { state, a } = await fixture()
    const episode = state.episodes[0]
    episode.splitScriptText = '--- #开场#\n林晚：你好。\n---\n回头。'
    episode.scriptText = '更早的剧本'
    const shot = episode.shots[0]
    shot.characters = [createCharacterConfig('林晚', true)]
    Object.assign(shot, { text: '用户改写', content: [{ type: 'obsolete' }], status: 'complete', detailVersions: [{ id: 'old', detail: {} }] })
    const files = buildDataFiles(state)
    files.get(a)!.appVersion = 14
    const remote = mergeDownloadedFiles(createInitialState(config), new Map([...files].map(([path, file]) => [path, parseDataFile(JSON.stringify(file), path)])))
    for (const result of [normalizeAppState({ ...state, version: 14 }, config), remote]) {
      const [first, next] = result.episodes.find(item => item.id === episode.id)!.shots
      assert(first.id === shot.id && first.remark === '开场' && shotText(first) === '林晚：你好。' && shotText(next) === '回头。', 'script or shot identity lost')
      assert(first.status === 'incomplete' && first.detailVersions.length === 1 && !('text' in first) && first.characters[0].name === '林晚', 'legacy details leaked or assets lost')
      assert(projectDocument(first.content).timing[0].config.kind === 'dialogue', 'dialogue was not recognized')
    }
  })
  await test('Canvas bindings survive Web editing, storage and WebDAV without local file paths', async () => {
    const { state, repository } = await fixture()
    const group = state.episodeGroups[0]
    const shot = state.episodes.find(ep => ep.groupId === group.id)!.shots[0]
    group.dreamina = {
      projectId: 'canvas-id', spaceId: 'personal', model: 'seedance_2.5', ratio: '9:16', resolution: '720p',
      materials: {
        'audio:林晚': { nodeId: 'voice', resourceId: 'audio' },
        'image:林晚': { nodeId: 'role', resourceId: 'image', fileHash: 'hash' },
      },
      videos: { [shot.detailVersions[0].id]: { duration:8,ratio:'16:9',discarded:['old'],
        history:[{resourceId:'result',createdAt:200,signature:'snapshot'}],
        task:{nodeId:'video',submitId:'submit',title:'1-1-1',signature:'snapshot'} } },
      nodes: { [shot.detailVersions[0].id]: { nodeId: 'video', signature: 'snapshot' } },
    }
    group.title = '修改剧名'
    await repository.save(state)
    const files = new Map([...buildDataFiles(state)].map(([path, file]) => [path, parseDataFile(JSON.stringify(file), path)]))
    for (const restored of [await repository.load(config), mergeDownloadedFiles(createInitialState(config), files)]) {
      const saved = restored.episodeGroups.find(item => item.id === group.id)!
      assert(canonicalJson(saved.dreamina) === canonicalJson(group.dreamina), 'canvas metadata lost')
      const version = restored.episodes.find(ep => ep.groupId === group.id)!.shots[0].detailVersions[0]
      assert(saved.dreamina?.nodes[version.id].nodeId === 'video', 'version link lost')
      assert(!restored.episodeGroups.find(item => item.title === 'Group B')!.dreamina, 'bindings leaked to other projects')
    }
  })
  await test('Shot detail versions survive local saves and WebDAV files', async () => {
    const { state, repository } = await fixture()
    const episode = state.episodes[0]
    const shot = episode.shots[0]
    shot.content = ['保留这个旧分镜。']
    const alternate = { id: 'alternate', detail: { ...createShotDetail(), content: ['备用镜头。'], durationLimitSeconds: 15 as const } }
    shot.detailVersions.push(alternate)
    selectShotVersion(shot, alternate)
    shot.showOutputSeconds = true
    shot.content = [{ type: 'shot', tenths: 38, camera: { scale: '近景' }, content: ['备用镜头。'] }]
    await repository.save(state)
    const files = new Map([...buildDataFiles(state)].map(([path, file]) => [path, parseDataFile(JSON.stringify(file), path)]))
    for (const restored of [await repository.load(config), mergeDownloadedFiles(state, files)]) {
      const result = restored.episodes.find(item => item.id === episode.id)!.shots[0]
      assert(result.detailVersions[1].id === alternate.id && result.detailVersions[1].detail === null, 'active version was not restored')
      assert(shotDetails(result).map(shotText).join('|') === '保留这个旧分镜。|备用镜头。', 'version texts were mixed')
      assert(result.durationLimitSeconds === 15 && result.showOutputSeconds === true && projectDocument(result.content).precisionTiming[0]?.camera?.scale === '近景', 'independent settings were lost')
    }
  })
  await test('Shared materials migrate to independent version snapshots and retain separate settings on reload', async () => {
    const { state, repository } = await fixture()
    const shot = state.episodes[0].shots[0]
    shot.scenes = [createSceneConfig('大厅', '白天', '室内', '亮着灯')]
    shot.characters = [{ ...createCharacterConfig('林晚', true), outfitId: 'original', statusText: '站在门口' }]
    shot.usePositionReference = true
    shot.referenceShotNumber = 1
    shot.detailVersions.push({ id: 'alternate-materials', detail: clone(shotDetailFields(shot)) })
    const migrated = normalizeAppState(state, config)
    const result = migrated.episodes[0].shots[0]
    selectShotVersion(result, result.detailVersions[1])
    assert(result.scenes[0].name === '大厅' && result.characters[0].name === '林晚'
      && result.usePositionReference && result.referenceShotNumber === 1, 'the alternate did not inherit legacy materials')
    result.scenes[0].name = '走廊'
    result.characters[0].statusText = '坐在窗边'
    result.characters[0].includeVoice = false
    result.usePositionReference = false
    result.referenceShotNumber = null
    await repository.save(migrated)
    for (const restored of [await repository.load(config), mergeDownloadedFiles(migrated, buildDataFiles(migrated))]) {
      const restoredShot = restored.episodes[0].shots[0]
      const [first, second] = shotDetails(restoredShot)
      assert(first.scenes[0].name === '大厅' && first.characters[0].statusText === '站在门口' && first.characters[0].includeVoice
        && first.usePositionReference && first.referenceShotNumber === 1, 'editing the alternate changed the original materials')
      assert(second.scenes[0].name === '走廊' && second.characters[0].statusText === '坐在窗边' && !second.characters[0].includeVoice
        && !second.usePositionReference && second.referenceShotNumber === null, 'the alternate materials did not survive reloading')
    }
  })
  await test('Legacy IndexedDB is backed up once and the next load uses the edited document', async () => {
    const { repository, storage, a } = await fixture()
    const key = STORE_PREFIX + a
    const records = await databaseRecords(repository.databaseName, data => {
      const old = JSON.parse(data.get(key)!)
      old.appVersion = 14
      old.episodes[0].scriptText = '第1集\n1-1 日 内 大厅\n走进大厅。\n1-2 夜 外 门前\n离开。'
      delete old.episodes[0].shots[0].content
      old.episodes[0].shots[0].document = { content: ['旧文档'] }
      data.set(key, JSON.stringify(old))
      data.delete(SCRIPT_BACKUP_KEY)
    })
    const state = await repository.load(config)
    const [shot, next] = state.episodes.find(item => item.groupId === JSON.parse(records.get(key)!).group.id)!.shots
    assert(shotText(shot) === '走进大厅。' && shotText(next) === '离开。' && next.unitNumber === 2 && !('document' in shot), 'original script fallback failed')
    shot.content = [{ type: 'shot', content: [{ type: 'dialogue', speaker: '林晚', description: '紧张', speed: 5, content: ['别动。'] }] }]
    await repository.save(state)
    const fresh = new LocalRepository(storage, repository.databaseName)
    const reloaded = await fresh.load(config)
    assert(shotText(reloaded.episodes.flatMap(item => item.shots).find(item => item.id === shot.id)!) === '林晚（紧张）：别动。', 'document was rebuilt twice')
    await fresh.save(reloaded)
    const saved = await databaseRecords(repository.databaseName)
    assert(JSON.parse(saved.get(SCRIPT_BACKUP_KEY)!)[key] === records.get(key), 'original file not backed up')
  })
  await test('Legacy projects use unit script text when available and never fall back to the old editor', () => {
    const state = createInitialState(config)
    state.version = 14
    const episode = state.episodes[0]
    episode.shots[0].content = ['旧正文']
    episode.units = [{ id: 'unit', unitNumber: 1, scriptText: '单元原文' } as typeof episode.units[number]]
    assert(shotText(normalizeAppState(state, config).episodes[0].shots[0]) === '单元原文', 'unit script lost')
    episode.units = []
    assert(shotText(normalizeAppState(state, config).episodes[0].shots[0]) === '', 'old editor was used as fallback')
  })
  await test('Profile lists retain any positive count, custom names, order and active ID', () => {
    for (const count of [1, 7, 40]) {
      const custom = cloneGlobalConfig(config)
      custom.prompt.profiles = Array.from({ length: count }, (_, index) => ({ ...config.prompt.profiles[0], id: `custom-${index}`, name: `自定义方案 ${index + 1}` }))
      custom.prompt.activeProfileId = custom.prompt.profiles[count - 1].id
      const normalized = normalizeGlobalConfig(custom)!
      assert(canonicalJson(normalized.prompt.profiles) === canonicalJson(custom.prompt.profiles), 'profile list truncated or expanded')
      const state = createInitialState(normalized)
      state.episodeGroups = [createEpisodeGroup(custom.prompt.activeProfileId)]
      const reloaded = normalizeAppState(state, config)
      assert(canonicalJson(reloaded.globalConfig.prompt.profiles) === canonicalJson(custom.prompt.profiles), 'runtime defaults replaced custom names or order')
      assert(reloaded.episodeGroups[0].promptProfileId === custom.prompt.activeProfileId, 'active binding changed')
    }
  })
  await test('Profile merges preserve local definitions and append new names without a count limit', () => {
    const imported = cloneGlobalConfig(config)
    imported.prompt.profiles[0].name = '同 ID 的云端名称'
    imported.prompt.profiles.push({ ...imported.prompt.profiles[0], id: 'new-scheme', name: '新增方案' })
    imported.prompt.profiles.push({ ...imported.prompt.profiles[1], id: 'same-name-other-id' })
    const merged = mergeGlobalConfigs(config, imported)
    assert(merged.prompt.profiles.length === config.prompt.profiles.length + 1, 'new profile lost or duplicate added')
    assert(merged.prompt.profiles[0].name === config.prompt.profiles[0].name, 'local definition changed')
    assert(merged.prompt.profiles.at(-1)?.id === 'new-scheme', 'new profile not appended')
    assert(merged.prompt.activeProfileId === config.prompt.activeProfileId, 'local default changed')
  })
  await test('More than four profiles and group bindings survive local storage and WebDAV', async () => {
    const f = await fixture(), dav = new MockDav()
    f.state.globalConfig.prompt.profiles = Array.from({ length: 7 }, (_, index) => ({ ...config.prompt.profiles[0], id: `custom-${index}`, name: `方案 ${index + 1}` }))
    f.state.globalConfig.prompt.activeProfileId = 'custom-6'
    f.state.episodeGroups[0].promptProfileId = 'custom-6'
    f.state.episodeGroups[1].promptProfileId = 'custom-4'
    await f.repository.save(f.state)
    const local = await f.repository.load(config)
    assert(local.globalConfig.prompt.profiles.length === 7 && local.episodeGroups[0].promptProfileId === 'custom-6', 'local reload truncated schemes')
    await upload(dav, f)
    const downloaded = mergeDownloadedFiles(createInitialState(config), (await downloadDataFiles(dav.client())).files)
    assert(canonicalJson(downloaded.globalConfig.prompt.profiles) === canonicalJson(f.state.globalConfig.prompt.profiles), 'WebDAV changed names or order')
    assert(downloaded.episodeGroups.find(group => group.id === f.state.episodeGroups[0].id)?.promptProfileId === 'custom-6', 'seventh scheme binding lost')
    const legacyFile = JSON.parse(dav.files.get(f.a)!.text)
    delete legacyFile.group.promptProfileId
    dav.set(f.a, JSON.stringify(legacyFile))
    const legacy = mergeDownloadedFiles(createInitialState(config), (await downloadDataFiles(dav.client())).files)
    assert(legacy.episodeGroups.find(group => group.id === f.state.episodeGroups[0].id)?.promptProfileId === 'custom-6', 'legacy slot beyond four rejected')
  })
  await test('Reordered remote profiles preserve local-only group bindings by ID', async () => {
    const f = await fixture(), dav = new MockDav()
    const local = (await fixture()).state
    const groupId = local.episodeGroups[1].id
    const expected = local.episodeGroups[1].promptProfileId
    f.state.globalConfig.prompt.profiles.reverse()
    f.state.globalConfig.prompt.profiles.forEach(profile => { profile.name = '改名 ' + profile.name })
    await upload(dav, f)
    const next = mergeDownloadedFiles(local, (await downloadDataFiles(dav.client())).files)
    assert(next.episodeGroups.find(group => group.id === groupId)?.promptProfileId === expected, 'sort or rename changed local-only binding')
    assert(next.globalConfig.prompt.profiles[0].name.startsWith('改名 '), 'custom names replaced by runtime defaults')
  })

  await test('Group results migrate from version 10 and normalize numeric values', async () => {
    const old = clone((await fixture()).state)
    old.version = 10
    old.episodeGroups.forEach((group) => {
      delete (group as Partial<typeof group>).results
      delete (group as Partial<typeof group>).fullName
    })
    const migrated = normalizeAppState(old, config)
    assert(migrated.version === APP_VERSION, 'version not migrated')
    assert(migrated.episodeGroups.every((group) => canonicalJson(group.results) === canonicalJson({ playCount: 0, commission: 0, received: false })), 'legacy defaults incorrect')
    assert(migrated.episodeGroups.every((group) => group.fullName === ''), 'legacy full name incorrect')
    assert(canonicalJson(normalizeGroupResults({ playCount: 12.34, commission: 8.9, received: true })) === canonicalJson({ playCount: 12, commission: 9, received: true }), 'numeric precision incorrect')
    assert(canonicalJson(normalizeGroupResults({ playCount: -2, commission: Infinity, received: 'true' })) === canonicalJson({ playCount: 0, commission: 0, received: false }), 'invalid values not normalized')
  })
  await test('Pending commission includes archived groups and reacts to receipt, renaming and deletion', async () => {
    const groups = (await fixture()).state.episodeGroups
    groups[0].title = 'B'; groups[1].title = 'A'
    groups[0].results = { playCount: 1, commission: 100, received: false }
    groups[1].results = { playCount: 3, commission: 200, received: false }
    const pending = pendingGroupResults(groups)
    assert(pending.total === 300 && pending.descriptions[0] === '《A》：3 万次播放', 'archive or sorting incorrect')
    groups[1].results.received = true
    groups[0].title = 'Renamed'
    assert(pendingGroupResults(groups).total === 100 && pendingGroupResults(groups).descriptions[0].includes('Renamed'), 'receipt or rename not reflected')
    assert(pendingGroupResults(groups.slice(1)).total === 0, 'deleted group still counted')
    groups[0].results.commission = 0
    assert(pendingGroupResults(groups).descriptions.length === 0, 'zero commission included')
  })
  await test('Group results persist locally, through JSON and WebDAV round trips', async () => {
    const f = await fixture()
    f.state.episodeGroups[1].results = { playCount: 123, commission: 900, received: false }
    f.state.episodeGroups[1].fullName = 'Full drama title'
    await f.repository.save(f.state)
    const loaded = await new LocalRepository(f.storage, f.repository.databaseName).load(config)
    assert(loaded.episodeGroups[1].results.commission === 900, 'local results lost')
    assert(loaded.episodeGroups[1].fullName === 'Full drama title', 'local full name lost')
    assert(normalizeAppState(clone(f.state), config).episodeGroups[1].results.playCount === 123, 'JSON results lost')
    assert(normalizeAppState(clone(f.state), config).episodeGroups[1].fullName === 'Full drama title', 'JSON full name lost')
    const dav = new MockDav()
    await upload(dav, f)
    const remote = await downloadDataFiles(dav.client())
    const restored = mergeDownloadedFiles(createInitialState(config), remote.files)
    assert(canonicalJson(restored.episodeGroups.find((group) => group.id === f.state.episodeGroups[1].id)?.results) === canonicalJson(f.state.episodeGroups[1].results), 'WebDAV results lost')
    assert(restored.episodeGroups.find((group) => group.id === f.state.episodeGroups[1].id)?.fullName === 'Full drama title', 'WebDAV full name lost')
  })
  await test('Version 11 full name migration is stable and retains existing results', async () => {
    const old = clone((await fixture()).state)
    old.version = 11
    delete (old.episodeGroups[0] as Partial<typeof old.episodeGroups[0]>).fullName
    old.episodeGroups[0].results = { playCount: 42, commission: 1000, received: true }
    const next = normalizeAppState(old, config)
    assert(next.episodeGroups[0].fullName === '' && next.episodeGroups[0].results.commission === 1000, 'version 11 migration lost metadata')
    assert(canonicalJson(normalizeAppState(clone(next), config)) === canonicalJson(next), 'migration is not stable')
  })

  await test('Legacy migration preserves IDs, archives and files, then removes verified legacy data', async () => {
    const f = await fixture()
    const old = f.original
    const loaded = await new LocalRepository(f.storage, f.repository.databaseName).load(config)
    assert(canonicalJson(loaded.episodes.map((e) => e.id).sort()) === canonicalJson(old.episodes.map((e: { id: string }) => e.id).sort()), 'episode ID changed')
    assert(loaded.episodeGroups[1].archived, 'archive lost')
    const records = await databaseRecords(f.repository.databaseName)
    assert(records.get(`${STORE_PREFIX}${f.a}`), 'group record missing')
    assert(!records.get(`${STORE_PREFIX}settings.json`)!.includes('episodes'), 'settings contains episodes')
    assert(!f.storage.getItem(STORAGE_KEY), 'verified old snapshot not removed')
  })
  await test('Editing settings writes no groups; editing one episode writes only its group', async () => {
    const f = await fixture()
    f.database.control.writes = []
    f.state.globalConfig.dataCollection.defaultPointCost += 1
    await f.repository.save(f.state)
    assert(!f.database.control.writes.some((key) => key.includes('groups/') || key.endsWith('ungrouped.json')), 'settings rewrote groups')
    f.database.control.writes = []
    f.state.episodes[0].scriptText = 'changed'
    await f.repository.save(f.state)
    assert(f.database.control.writes.includes(`${STORE_PREFIX}${f.a}`), 'edited group not written')
    assert(!f.database.control.writes.includes(`${STORE_PREFIX}${f.b}`), 'other group rewritten')
    assert(!f.database.control.writes.includes(`${STORE_PREFIX}settings.json`), 'episode rewrote settings')
  })
  await test('Moving episode updates both records and rolls back on quota failure', async () => {
    const f = await fixture()
    const previous = canonicalJson(await new LocalRepository(f.storage, f.repository.databaseName).load(config))
    f.state.episodes[0].groupId = f.state.episodeGroups[1].id
    f.database.control.failOnce = `${STORE_PREFIX}${f.b}`
    await rejects(() => f.repository.save(f.state), 'quota must fail')
    assert(canonicalJson(await new LocalRepository(f.storage, f.repository.databaseName).load(config)) === previous, 'partial save remained')
    await f.repository.save(f.state)
    assert((await new LocalRepository(f.storage, f.repository.databaseName).load(config)).episodes.filter((e) => e.groupId === f.state.episodeGroups[1].id).length === 2, 'move missing')
  })
  await test('Interrupted transaction is rolled back; migration failure retains old snapshot', async () => {
    const f = await fixture()
    const key = `${STORE_PREFIX}${f.a}`
    const storage = new MemoryStorage()
    for (const [key, value] of await databaseRecords(f.repository.databaseName)) storage.setItem(key, value)
    const before = storage.getItem(key)
    storage.setItem(`${STORE_PREFIX}transaction`, JSON.stringify([{ key, before, after: 'broken' }]))
    storage.setItem(key, 'broken')
    storage.setItem(STORAGE_KEY, JSON.stringify(f.state))
    const previous = canonicalJson([...storage.data])
    const database = recordingDatabase()
    database.control.failOnce = `${STORE_PREFIX}${f.b}`
    const repository = new LocalRepository(storage, testDatabaseName(), database.factory)
    await rejects(() => repository.load(config), 'migration should fail')
    assert(canonicalJson([...storage.data]) === previous, 'failed migration changed original')
    assert((await databaseRecords(repository.databaseName)).size === 0, 'failed migration left partial records')
    const loaded = await repository.load(config)
    assert(loaded.episodeGroups.length === 3 && !storage.getItem(key), 'retry or legacy recovery failed')
  })
  await test('Other tab writes are detected; corrupt files never fall back to stale legacy data', async () => {
    const f = await fixture()
    const other = new LocalRepository(f.storage, f.repository.databaseName)
    await other.load(config)
    f.state.episodes[0].scriptText = 'new'
    await f.repository.save(f.state)
    await rejects(() => other.save(f.state), 'stale tab write accepted')
    f.storage.setItem(STORAGE_KEY, JSON.stringify(f.original))
    await databaseRecords(f.repository.databaseName, records => records.set(`${STORE_PREFIX}${f.a}`, '{broken'))
    await rejects(() => new LocalRepository(f.storage, f.repository.databaseName).load(config), 'corrupt file replaced with defaults')
    assert(f.storage.getItem(STORAGE_KEY), 'legacy removed')
  })
  await test('Initial upload creates per-group files; repeat upload performs no PUT', async () => {
    const f = await fixture(), dav = new MockDav()
    assert((await upload(dav, f)).complete, 'initial upload failed')
    assert(dav.files.size === 5 && dav.collections.has('groups/'), 'wrong file layout')
    dav.calls = []
    assert((await upload(dav, f)).complete, 'repeat failed')
    assert(!dav.calls.some((call) => call.method === 'PUT'), 'unchanged files uploaded')
    assert((await readSyncTarget(f.repository, identity)).lastCompleteAt, 'complete timestamp missing')
  })
  await test('Download retains IDs, local-only groups and profile slot binding', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const local = (await fixture()).state
    const oldIds = local.episodeGroups.map((group) => group.id)
    const downloaded = await downloadDataFiles(dav.client())
    const next = mergeDownloadedFiles(local, downloaded.files)
    assert(oldIds.every((id) => next.episodeGroups.some((group) => group.id === id)), 'local-only group lost')
    assert(next.episodes.some((e) => e.id === f.state.episodes[0].id), 'remote ID regenerated')
    assert(next.episodeGroups.find((g) => g.id === f.state.episodeGroups[1].id)?.promptProfileId === config.prompt.profiles[1].id, 'slot binding lost')
  })
  await test('Two-device edits conflict only on changed remote group; other uploads continue', async () => {
    const a = await fixture(), dav = new MockDav()
    await upload(dav, a)
    const b = await fixture()
    const downloaded = await downloadDataFiles(dav.client())
    b.state = mergeDownloadedFiles(a.state, downloaded.files)
    await b.repository.save(b.state, { identity, update: (target) => acceptDownloadedFiles(target, downloaded.files, downloaded.remote) })
    a.state.episodes[0].scriptText = 'Device A'
    await upload(dav, a)
    b.state.episodes.find((episode) => episode.groupId === a.state.episodeGroups[1].id)!.scriptText = 'Device B'
    let conflicts: string[] = []
    const result = await upload(dav, b, { confirmOverwrite: async (items) => { conflicts = items.map((item) => item.path); return false } })
    assert(!result.complete && conflicts.length === 1 && conflicts[0] === a.a, 'wrong conflicts')
    assert(dav.files.get(a.b)!.text.includes('Device B'), 'independent group upload did not continue')
    assert(dav.files.get(a.a)!.text.includes('Device A'), 'remote change overwritten')
  })
  await test('Conditional PUT prevents a change made after overwrite confirmation', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    dav.set(f.a, dav.files.get(f.a)!.text.replace('Group A', 'Remote'))
    f.state.episodeGroups[0].title = 'Local'
    const result = await upload(dav, f, { confirmOverwrite: async () => {
      dav.set(f.a, dav.files.get(f.a)!.text.replace('Remote', 'Newest'))
      return true
    } })
    assert(result.results.some((r) => r.path === f.a && r.status === 'failed'), 'race not rejected')
    assert(dav.files.get(f.a)!.text.includes('Newest'), 'new version overwritten')
  })
  await test('Missing ETag never allows silent overwrite', async () => {
    const f = await fixture(), dav = new MockDav()
    dav.withEtag = false
    await upload(dav, f)
    f.state.episodeGroups[0].title = 'changed'
    dav.calls = []
    const result = await upload(dav, f)
    assert(result.results.some((r) => r.path === f.a && r.status === 'failed' && r.message.includes('ETag')), 'missing ETag accepted')
    assert(!dav.calls.some((c) => c.method === 'PUT' && c.path === f.a), 'unsafe PUT sent')
  })
  await test('Partial upload preserves successes and retries only unfinished files', async () => {
    const f = await fixture(), dav = new MockDav()
    dav.errors.set(`PUT:${f.b}`, 500)
    assert(!(await upload(dav, f)).complete, 'partial operation marked complete')
    assert((await readSyncTarget(f.repository, identity)).lastCompleteAt === null, 'partial operation timestamp updated')
    assert((await readSyncTarget(f.repository, identity)).files[f.a], 'successful baseline lost')
    dav.errors.clear(); dav.calls = []
    assert((await upload(dav, f)).complete, 'retry failed')
    assert(dav.calls.filter((c) => c.method === 'PUT').length === 1, 'successful files retransmitted')
  })
  await test('Deleted group is tracked per target; cancellation retains file and tombstone', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const id = f.state.episodeGroups[0].id
    f.state.episodeGroups.shift()
    f.state.episodes = f.state.episodes.filter((e) => e.groupId !== id)
    await f.repository.save(f.state)
    const result = await upload(dav, f, { confirmDelete: async () => false })
    assert(!result.complete && dav.files.has(f.a), 'cancelled deletion removed cloud file')
    assert((await readSyncTarget(f.repository, identity)).pendingDeletes.includes(f.a), 'tombstone lost')
    assert((await readSyncTarget(f.repository, 'other-target')).pendingDeletes.length === 0, 'deletion leaked to another target')
    await upload(dav, f)
    assert(!dav.files.has(f.a) && !(await readSyncTarget(f.repository, identity)).pendingDeletes.includes(f.a), 'confirmed deletion failed')
  })
  await test('Delete race retains cloud file and pending deletion', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const id = f.state.episodeGroups[0].id
    f.state.episodeGroups.shift(); f.state.episodes = f.state.episodes.filter((e) => e.groupId !== id)
    await f.repository.save(f.state)
    const result = await upload(dav, f, { confirmDelete: async () => { dav.set(f.a, dav.files.get(f.a)!.text); return true } })
    assert(result.results.some((r) => r.path === f.a && r.status === 'failed'), 'delete race ignored')
    assert(dav.files.has(f.a) && (await readSyncTarget(f.repository, identity)).pendingDeletes.includes(f.a), 'file or tombstone lost')
  })
  await test('Downloading a deleted group restores it and clears its tombstone atomically', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const group = f.state.episodeGroups.shift()!
    f.state.episodes = f.state.episodes.filter((e) => e.groupId !== group.id)
    await f.repository.save(f.state)
    const downloaded = await downloadDataFiles(dav.client())
    const next = mergeDownloadedFiles(f.state, downloaded.files)
    await f.repository.save(next, { identity, update: (target) => acceptDownloadedFiles(target, downloaded.files, downloaded.remote) })
    assert((await new LocalRepository(f.storage, f.repository.databaseName).load(config)).episodeGroups.some((g) => g.id === group.id), 'group not restored')
    assert(!(await readSyncTarget(f.repository, identity)).pendingDeletes.includes(f.a), 'tombstone remains')
  })
  await test('Corrupt and duplicate-ID downloads fail before any local writes', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    f.database.control.writes = []
    const valid = dav.files.get(f.a)!.text
    dav.set(f.a, '{broken')
    await rejects(() => downloadDataFiles(dav.client()), 'corrupt file accepted')
    assert(!f.database.control.writes.length, 'download failure mutated local data')
    dav.set(f.a, valid)
    const other = JSON.parse(dav.files.get(f.b)!.text)
    other.episodes[0].id = f.state.episodes[0].id
    dav.set(f.b, JSON.stringify(other))
    await rejects(() => downloadDataFiles(dav.client()), 'duplicate ID accepted')
  })
  await test('Download detects cloud edits while fetching the batch', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    let reads = 0
    dav.hook = (method, path) => { if (method === 'GET' && path === f.a && ++reads === 2) dav.set(path, dav.files.get(path)!.text.replace('Group A', 'Changed')) }
    await rejects(() => downloadDataFiles(dav.client()), 'mixed download accepted')
  })
  await test('Failed destination upload prevents deletion of moved-from cloud group', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const group = f.state.episodeGroups.shift()!
    f.state.episodes.filter((e) => e.groupId === group.id).forEach((e) => { e.groupId = f.state.episodeGroups[0].id })
    await f.repository.save(f.state)
    dav.errors.set(`PUT:${f.b}`, 500)
    await upload(dav, f)
    assert(dav.files.has(f.a), 'only cloud copy deleted')
  })
  await test('Legacy episode data is kept until its project is uploaded and never downloads twice', async () => {
    const f = await fixture(), dav = new MockDav()
    dav.collections.add('groups/')
    const legacyPath = 'ungrouped.json'
    for (const [path, file] of buildDataFiles(f.original)) dav.set(path, canonicalJson(file))
    const legacyEpisode = f.original.episodes[2]
    const migratedEpisode = f.state.episodes.find(episode => episode.id === legacyEpisode.id)!
    const projectPath = groupFilePath(migratedEpisode.groupId!)
    dav.errors.set(`PUT:${projectPath}`, 500)
    assert(!(await upload(dav, f)).complete, 'failed upload reported success')
    assert(dav.files.get(legacyPath)!.text.includes(legacyEpisode.id), 'legacy copy cleared before project upload')
    dav.errors.delete(`PUT:${projectPath}`)
    dav.set(projectPath, canonicalJson(buildDataFiles(f.state).get(projectPath)))
    const downloaded = mergeDownloadedFiles(f.state, (await downloadDataFiles(dav.client())).files)
    assert(downloaded.episodes.filter(episode => episode.id === legacyEpisode.id).length === 1, 'migrated episode duplicated')
    assert((await upload(dav, f)).complete && !dav.files.get(legacyPath)!.text.includes(legacyEpisode.id), 'legacy payload not cleared on retry')
  })
  await test('Authentication failure, invalid directory XML and external listing URLs fail safely', async () => {
    const f = await fixture(), dav = new MockDav()
    dav.errors.set('PROPFIND:', 401)
    await rejects(() => upload(dav, f), 'authentication failure ignored')
    assert(!dav.calls.some((c) => c.method === 'PUT'), 'write after auth failure')
    await rejects(() => parseWebDavListing('<bad/>', 'http://localhost/dav/scripts/'), 'bad XML accepted')
    await rejects(() => parseWebDavListing('<d:multistatus xmlns:d="DAV:"><d:response><d:href>http://other.example/x.json</d:href><d:status>HTTP/1.1 200 OK</d:status></d:response></d:multistatus>', 'http://localhost/dav/scripts/'), 'external URL accepted')
  })
  await test('Profile ID changes preserve local-only group slots after download', async () => {
    const f = await fixture(), dav = new MockDav()
    f.state.globalConfig.prompt.profiles.forEach((p, index) => { p.id = `cloud-profile-${index}` })
    f.state.globalConfig.prompt.activeProfileId = 'cloud-profile-0'
    f.state.episodeGroups[0].promptProfileId = 'cloud-profile-0'
    f.state.episodeGroups[1].promptProfileId = 'cloud-profile-1'
    await upload(dav, f)
    const local = (await fixture()).state
    const localGroup = local.episodeGroups[1].id
    const downloaded = await downloadDataFiles(dav.client())
    const next = mergeDownloadedFiles(local, downloaded.files)
    assert(next.episodeGroups.find((g) => g.id === localGroup)?.promptProfileId === 'cloud-profile-1', 'local-only slot was not remapped')
  })
  await test('Network errors and invalid settings files cannot modify local storage', async () => {
    const f = await fixture(), dav = new MockDav()
    await upload(dav, f)
    const before = canonicalJson([...(await databaseRecords(f.repository.databaseName))])
    const disconnected = new WebDavClient(settings, async () => { throw new TypeError('network offline') })
    await rejects(() => downloadDataFiles(disconnected), 'network failure ignored')
    dav.set('settings.json', JSON.stringify({ formatVersion: 1, appVersion: f.state.version, kind: 'settings', globalConfig: {} }))
    await rejects(() => downloadDataFiles(dav.client()), 'invalid settings accepted')
    assert(canonicalJson([...(await databaseRecords(f.repository.databaseName))]) === before, 'failure modified local database')
  })
  await test('Direct directory URLs are not extended; original connectivity status codes work', async () => {
    const urls: string[] = []
    const client = new WebDavClient(settings, async (url, init) => {
      urls.push(String(url))
      if (init?.method === 'PROPFIND') return new Response(null, { status: 200 })
      return new Response(null, { status: 404 })
    })
    await client.test()
    await client.read('settings.json')
    assert(urls[0] === settings.baseUrl, 'test used a different directory')
    assert(urls[1] === `${settings.baseUrl}settings.json`, 'an extra directory was appended')
  })
  await test('Proxy directory mapping accepts direct children but rejects outside files', async () => {
    const xml = (href: string, collection = false) => `<d:multistatus xmlns:d="DAV:"><d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype>${collection ? '<d:collection/>' : ''}</d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`
    const client = new WebDavClient(settings, async (_url, init) => new Response(
      new Headers(init?.headers).get('Depth') === '0' ? xml('/backend/scripts', true) : xml('/backend/scripts/settings.json'), { status: 207 }))
    assert((await client.list())?.[0]?.path === 'settings.json', 'proxy mapping rejected')
    await rejects(() => parseWebDavListing(xml('/backend/other/file.json'), settings.baseUrl, '/backend/scripts'), 'outside file accepted')
    await rejects(() => parseWebDavListing(xml('http://other.example/backend/scripts/file.json'), settings.baseUrl, '/backend/scripts'), 'external origin accepted')
  })
  return { passed: results.filter((r) => r.passed).length, total: results.length, results }
}
