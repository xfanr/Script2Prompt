import { _electron, chromium } from 'playwright-core'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createServer as vite } from 'vite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import electron from 'electron'

const profile = await mkdtemp(join(tmpdir(), 's2p-test-'))
const packaged = process.argv.includes('--packaged')
if (packaged) {
  const manifest = await readFile('release/latest.yml', 'utf8')
  const installer = manifest.match(/^path: (.+)$/m)[1]
  const hash = createHash('sha512')
  for await (const chunk of createReadStream(join('release', installer))) hash.update(chunk)
  assert.equal(hash.digest('base64'), manifest.match(/^sha512: (.+)$/m)[1])
  console.log('Update manifest matches installer')
}
const executablePath = packaged ? join(process.cwd(), 'release/win-unpacked/Script2Prompt.exe') : electron
const args = ['--user-data-dir=' + profile]
if (!packaged) args.push('.')
const launch = () => _electron.launch({ executablePath, args, timeout: 20000 })
const server = await vite({ server: { port: 0, host: '127.0.0.1' } })
let app, browser
let stored = ''
const dav = createServer(async (req, res) => {
  if (!req.headers.authorization) return res.writeHead(401).end()
  if (req.method === 'PROPFIND') return res.writeHead(207).end()
  if (req.method === 'PUT') {
    for await (const chunk of req) stored += chunk
    return res.writeHead(201).end()
  }
  res.writeHead(200, {etag: '"test"'}).end(stored)
})
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'msedge' })
  const web = await browser.newPage()
  await web.goto(server.resolvedUrls.local[0] + 'tests/storage-webdav.html')
  await web.waitForFunction(() => window.testResults)
  const report = await web.evaluate(() => window.testResults)
  console.log('Web storage and WebDAV:', report.passed, '/', report.total)
  assert.deepEqual(report.results.filter(item => !item.passed), [])
  const backup = await web.evaluate(async () => {
    const { APP_VERSION, createEpisodeGroup, createEpisode } = await import('/src/defaults.ts')
    const group = createEpisodeGroup('prompt-slot-1')
    group.title = '桌面迁移验证'
    group.dreamina = {
      projectId: 'fixture', spaceId: 'offline-test', model: 'seedance_2.5', ratio: '9:16', resolution: '720p',
      materials: { 'image:客厅': { nodeId: 'scene', resourceId: 'picture' } }, nodes: {},
    }
    return { version: APP_VERSION, episodeGroups: [group], episodes: [{ ...createEpisode(), groupId: group.id }] }
  })
  await browser.close()
  await server.close()
  dav.listen(0, '127.0.0.1')
  await once(dav, 'listening')
  const url = 'http://127.0.0.1:' + dav.address().port + '/webdav/'
  // Two seconds of 8 kHz mono silence, served through the same protocol as canvas previews.
  const wav = Buffer.alloc(32044)
  Buffer.from('52494646247d000057415645666d74201000000001000100401f0000803e00000200100064617461007d0000','hex').copy(wav)
  const voice = join(profile, 'voice.wav')
  await writeFile(voice, wav)
  await writeFile(join(profile, 'material-folders.json'), JSON.stringify({voice}))
  app = await launch()
  const page = await app.firstWindow()
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => console.log(error.message))
  assert.equal(await app.evaluate(({app}) => app.getPath('userData')), profile)
  const bar = page.locator('.desktop-titlebar')
  await bar.waitFor()
  assert.deepEqual(await bar.locator('button[aria-haspopup]').allTextContents(), ['工作台','视图'])
  assert.equal(await bar.locator('.window-actions button').count(),3)
  await bar.getByTitle('向下还原').click()
  await bar.getByTitle('最大化').click()
  await bar.getByTitle('向下还原').waitFor()
  assert.equal((await bar.boundingBox()).height,36)
  await app.evaluate(({BrowserWindow})=>{
    const {webContents}=BrowserWindow.getAllWindows()[0]
    for(const type of ['keyDown','keyUp'])webContents.sendInputEvent({type,keyCode:'Alt'})
  })
  assert.equal(await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isMenuBarVisible()),false)
  await page.getByRole('button', {name:'WebDAV 设置'}).click()
  await page.locator('.el-overlay:visible').first().waitFor()
  assert.equal((await page.locator('.el-overlay:visible').first().boundingBox()).y,36)
  await bar.getByTitle('关闭').hover()
  console.log('Desktop loaded', page.url())
  const playback = await page.evaluate(async () => {
    const {manual} = await window.s2pDesktop.canvas('local', {ids:['voice']})
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.muted = true
    const ready = new Promise((resolve,reject) => {
      audio.onloadedmetadata = resolve
      audio.onerror = () => reject(Error(audio.error.message))
    })
    audio.src = manual[0].url
    await ready
    audio.currentTime = 1
    await audio.play()
    audio.pause()
    return [audio.duration,audio.currentTime]
  })
  assert.equal(playback[0],2)
  assert.ok(playback[1] >= 1)
  console.log('Desktop media metadata, seek and playback passed')
  await page.getByPlaceholder('https://example.com/webdav/').fill(url)
  await page.locator('#webdav-settings-username').fill('test')
  await page.locator('#webdav-settings-password').fill('test')
  await page.getByText('测试', {exact:true}).click()
  await page.getByText('WebDAV 连接成功').waitFor()
  const read = await page.evaluate(async url => {
    const headers = {authorization: 'Basic dGVzdDp0ZXN0'}
    await window.s2pDesktop.webDav({url, method: 'PUT', headers, body: 'test'})
    return window.s2pDesktop.webDav({url, method: 'GET', headers})
  }, url)
  assert.deepEqual(read, {status:200, text:'test', etag:'"test"'})
  console.log('Desktop WebDAV passed')
  await page.getByRole('button', {name:'保存',exact:true}).click()
  await page.locator('input.file-input').first().setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))})
  await page.getByText('全部替换', {exact:true}).click()
  await page.getByText('桌面迁移验证', {exact:true}).first().waitFor()
  const second = spawn(executablePath, args, {windowsHide:true})
  assert.equal((await once(second, 'exit'))[0], 0)
  assert.equal(app.windows().length, 1)
  console.log('Import and single instance passed')
  await app.close()
  app = await launch()
  const next = await app.firstWindow()
  await next.getByText('桌面迁移验证', {exact:true}).first().waitFor({timeout:8000})
  await next.getByRole('button', {name:'WebDAV 设置'}).click()
  assert.equal(await next.locator('#webdav-settings-password').inputValue(), '')
  assert.equal(await next.getByPlaceholder('https://example.com/webdav/').inputValue(), url)
  await next.evaluate(() => {
    window.showSaveFilePicker = async () => ({
      createWritable: async () => ({
        write: async blob => { window.exported = JSON.parse(await blob.text()) },
        close() {},
      }),
    })
  })
  await next.getByText('导出单文件', {exact:true}).click()
  await next.waitForFunction(() => window.exported)
  const exported = await next.evaluate(() => window.exported)
  assert.deepEqual(exported.episodeGroups[0].dreamina, backup.episodeGroups[0].dreamina)
  assert.equal(exported.episodeGroups[0].title, backup.episodeGroups[0].title)
  assert.equal(exported.episodes[0].groupId, exported.episodeGroups[0].id)
  console.log('Restart persistence passed')
} finally {
  await browser?.close()
  await server.close()
  dav.close()
  await app?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
