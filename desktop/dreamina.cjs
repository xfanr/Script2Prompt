const { app, dialog, shell, ipcMain, net } = require('electron')
const { execFile } = require('node:child_process')
const { randomUUID, createHash } = require('node:crypto')
const fs = require('node:fs/promises')
const { createReadStream, existsSync } = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const binary = path.join(app.getPath('home'), 'bin', 'dreamina-canvas.exe')
const fileTypes = { image: ['jpg','jpeg','png'], audio: ['mp3','wav','m4a','aac','flac','ogg'] }
const files = new Map()
const previews = new Map()
const settingsPath = path.join(app.getPath('userData'), 'material-folders.json')
let folders = {}

// No shell or arbitrary CLI arguments cross the renderer boundary.
function run(args) {
  return new Promise((resolve, reject) => {
    execFile(existsSync(binary) ? binary : 'dreamina-canvas.exe',
      ['--format=json', '--non-interactive', ...args], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
      (error, out, err) => {
        if (error?.code === 'ENOENT') return reject(Error('未安装即梦画布 CLI'))
        const line = (out.trim() || err.trim()).split('\n').at(-1)
        let result
        try { result = JSON.parse(line) } catch { return reject(Error('即梦 CLI 未返回有效数据')) }
        if (result.deletionConfirmation) return resolve(result.deletionConfirmation)
        if (!result.ok && args[1]==='run' && result.partialData?.items?.[0]?.state==='rejected') return resolve(result.partialData)
        if (!result.ok) return reject(Error(result.error?.diagnostics?.[0]?.detail || result.error?.message || '即梦请求失败'))
        resolve(result.data)
      })
  })
}

async function list(args, nodes = false) {
  const items = []
  let page = []
  do {
    const data = await run([...args, ...page])
    items.push(...data.items)
    if (!data.hasMore) return items
    if (nodes && items.length > 1000) throw Error('画布节点超过 CLI 分页范围，请按类型筛选')
    page = nodes ? ['--offset=' + items.length] : ['--cursor=' + data.nextCursor]
  } while (true)
}

function register(file) {
  const ext = path.extname(file).slice(1).toLowerCase()
  const type = Object.keys(fileTypes).find(kind => fileTypes[kind].includes(ext))
  if (!type) return
  const id = createHash('sha256').update(file).digest('hex')
  files.set(id, file)
  return { id, name: path.basename(file), type, url: 's2p://workbench/media/' + id }
}

async function scan(folder) {
  if (!folder || !existsSync(folder)) return []
  const entries = await fs.readdir(folder, { withFileTypes: true })
  return entries.filter(e => e.isFile()).map(e => register(path.join(folder, e.name))).filter(Boolean)
}

async function pick(type) {
  const { filePaths } = await dialog.showOpenDialog(type ? {
    properties: ['openFile'], filters: [{name: type === 'image' ? '图片' : '音频', extensions: fileTypes[type]}],
  } : { properties: ['openDirectory'] })
  const file = filePaths[0]
  if (!file) return
  if (type) return register(file)
  await fs.mkdir(path.join(file, '素材'), {recursive:true})
  await fs.mkdir(path.join(file, '视频'), {recursive:true})
  const id = randomUUID()
  folders[id] = file
  await fs.writeFile(settingsPath, JSON.stringify(folders))
  return { id, path: file }
}

async function saveBinding(fileId) {
  const file = files.get(fileId)
  folders[fileId] = file
  await fs.writeFile(settingsPath, JSON.stringify(folders))
}

async function cloudFile(projectId, resourceId, type) {
  const key = createHash('sha256').update(projectId + ':' + resourceId).digest('hex')
  if (!previews.has(key)) {
    const dir = path.join(app.getPath('temp'), 's2p-preview', key)
    previews.set(key, (async () => {
      await fs.mkdir(dir, {recursive:true})
      const file = path.join(dir, type === 'audio' ? 'preview.mp3' : 'preview.png')
      if (!existsSync(file)) await run(['resource','download','--project-id='+projectId,'--output='+file,'--',resourceId])
      return register(file).url
    })().catch(error => { previews.delete(key); throw error }))
  }
  return previews.get(key)
}

async function command(op, x) {
  const p = '--project-id=' + x.projectId
  const n = '--node-id=' + x.nodeId
  const title = '--title=' + x.title
  switch (op) {
    case 'version': return (await run(['version'])).version
    case 'install': return shell.openExternal('https://jimeng.jianying.com/tutorials/canvas-cli')
    case 'update': await run(['update']); return
    case 'account': {
      if (!(await run(['auth','status'])).loggedIn) return null
      const account = await run(['auth','account'])
      const space = await run(['space','current'])
      return { name: account.displayName, credits: space.credits?.available ?? account.availableCredits,
        vip: account.vipLevel, space: space.kind === 'personal' ? '个人空间' : space.displayName,
        spaceId: String(space.teamId ?? space.userId ?? account.userId) }
    }
    case 'teams': return list(['team','ls'])
    case 'space': await run(['space','use',...(x.id ? ['team','--',String(x.id)] : ['personal'])]); return
    case 'login': {
      const { challenge } = await run(['auth','login','--no-browser'])
      if (!challenge) return
      await shell.openExternal(challenge.verificationUriComplete)
      await run(['auth','wait','--device-code='+challenge.deviceCode,'--timeout=5m'])
      return
    }
    case 'logout': await run(['auth','logout']); return
    case 'models': return (await run(['model','ls','--type=video','--refresh'])).items
    case 'canvases': return list(['canvas','ls'])
    case 'create': return (await run(['canvas','create','--',x.title])).project
    case 'open': return shell.openExternal('https://jimeng.jianying.com/ai-tool/ai-canvas/' + encodeURIComponent(x.projectId))
    case 'folder': return pick()
    case 'drop': return register(x)
    case 'pick': return pick(x.type)
    case 'bind': return saveBinding(x.id)
    case 'local': {
      const folder = folders[x.folder]
      const manual = []
      for (const id of x.ids) if (folders[id] && existsSync(folders[id])) manual.push(register(folders[id]))
      return { path: folder, manual, files: folder ? await scan(path.join(folder,'素材')) : [] }
    }
    case 'hash': {
      const hash = createHash('sha256')
      for await (const data of createReadStream(files.get(x.id))) hash.update(data)
      return hash.digest('hex')
    }
    case 'nodes': return list(['node','ls',p,'--limit=50'], true)
    case 'resources': {
      const links = {}
      for (let i=0; i<x.ids.length; i+=10) {
        const result = await run(['node','show',p,...x.ids.slice(i,i+10).map(id=>'--node-id='+id)])
        for (const {node} of result.nodes) {
          const resource = node?.resources.find(r=>r.status==='success')
          if (resource) links[node.nodeId] = resource.resourceId
        }
      }
      return links
    }
    case 'show': return (await run(['node','show',p,n])).nodes[0].node
    case 'preview': return cloudFile(x.projectId,x.resourceId,x.type)
    case 'upload': {
      const file = files.get(x.id)
      if (!file) throw Error('请点击素材库的「刷新目录和画布」')
      const resource = await run(['resource','upload',p,'--file='+file,'--name='+x.title])
      const {node} = await run(['node','create',resource.mediaType,p,title,'--import-kind=local_upload','--resource-id='+resource.resourceId])
      return { nodeId: node.nodeId, resourceId: resource.resourceId }
    }
    case 'video': {
      const {mode,model,ratio,resolution,durationSeconds,prompt,outputCount} = x.settings
      const args = ['node',x.nodeId ? 'edit' : 'create','video',p,title,'--mode='+mode,'--model='+model,
        '--ratio='+ratio,'--resolution='+resolution,'--duration='+durationSeconds,'--prompt='+prompt,'--count='+outputCount]
      if (x.nodeId) args.push(n)
      return (await run(args)).node
    }
    case 'quote': {
      const quote = await run(['node','quote',p,n])
      const item = quote.items[0]
      if (item.error || !quote.confirmable || !Number.isInteger(quote.totalMaxCredits))
        throw Error(item.error?.message || '当前节点无法报价')
      return {credits:quote.totalMaxCredits, draft:quote.draftVersion, subject:quote.consumptionSubject}
    }
    case 'generate': {
      const {credits,draft,subject} = x.quote
      let auth
      try {
        const fresh = await command('quote',x)
        if (fresh.credits > credits || fresh.draft !== draft || JSON.stringify(fresh.subject)!==JSON.stringify(subject))
          return {state:'rejected',message:'报价或画布已变更，请重新确认'}
        auth = await run(['node','confirm',p,n,'--credit-ceiling='+credits,'--yes'])
      } catch (error) {
        return {state:'rejected',message:error.message}
      }
      const result = await run(['node','run',p,n,'--submit-id='+x.submitId,'--credit-token='+auth.creditConfirmationToken])
      const item = result.items[0]
      return {state:item.state,message:item.error?.message}
    }
    case 'status': return run(['operation','status',p,'--',x.submitId])
    case 'videoUrl': return (await run(['resource','download','--url-only',p,'--',x.resourceId])).downloadUrl
    case 'openVideos':
    case 'downloadVideo': {
      const root = folders[x.folder]
      if (!root) throw Error('请先选择项目目录')
      const dir = path.join(root,'视频')
      await fs.mkdir(dir,{recursive:true})
      if (op === 'openVideos') {
        const error = await shell.openPath(dir)
        if (error) throw Error(error)
        return
      }
      if (!/^[0-9A-Za-z_-]+$/.test(x.title)) throw Error('分镜编号无效')
      const tmp = path.join(dir,randomUUID()+'.mp4')
      try {
        await run(['resource','download',p,'--output='+tmp,'--',x.resourceId])
        let name = x.title
        for (;;) {
          try {
            await fs.copyFile(tmp,path.join(dir,name+'.mp4'),fs.constants.COPYFILE_EXCL)
            return name+'.mp4'
          } catch (e) {
            if (e.code !== 'EEXIST') throw e
            name += '+'
          }
        }
      } finally { await fs.rm(tmp,{force:true}) }
    }
    case 'removeUnused': {
      const info = await run(['node','delete',p,n])
      const item = info.nodes[0]
      if (!['image','audio'].includes(item.type) || item.childCount || item.referenceCount || item.edgeCount) return false
      const answer = await dialog.showMessageBox({
        type:'warning', buttons:['保留','删除旧素材节点'], defaultId:0, cancelId:0,
        message:'删除旧素材节点「'+item.title+'」？',
        detail:'画布 '+x.projectId+'\n子节点 0 · 连线 0 · 引用 0\n新素材已关联。删除不会移除素材资源。',
      })
      if (!answer.response) return false
      const update = '--update-id=' + info.updateId
      const approval = await run(['node','delete','confirm',p,n,update])
      await run(['node','delete',p,n,update,'--delete-token='+approval.deleteConfirmationToken])
      return true
    }
    default: throw Error('未知操作')
  }
}

exports.media = async (id, range) => {
  const file = files.get(id)
  if (!file) return new Response(null, {status:404})
  const response = await net.fetch(pathToFileURL(file).href, { headers: range ? { Range: range } : {} })
  if (!range || !response.ok) return response
  const { size } = await fs.stat(file)
  // Electron file fetch slices the body but omits the partial response headers needed for audio seeking.
  const [first, last] = range.slice(6).split('-')
  const start = first ? Number(first) : Math.max(0, size - Number(last))
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1
  const headers = new Headers(response.headers)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Content-Length', String(end - start + 1))
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  return new Response(response.body, { status: 206, headers })
}
exports.setup = async home => {
  if (existsSync(settingsPath)) folders = JSON.parse(await fs.readFile(settingsPath,'utf8'))
  ipcMain.handle('dreamina', (event, op, data) => {
    if (event.senderFrame.url !== home) throw Error('无效的工作台来源')
    return command(op, data)
  })
}
