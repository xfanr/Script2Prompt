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
const hashes = new Map()
const waiting = new Set()
let directory
exports.stopWaiting = () => {
  for (const child of waiting) child.kill()
}
let cache
const settingsPath = path.join(app.getPath('userData'), 'material-folders.json')
let folders = {}

// No shell or arbitrary CLI arguments cross the renderer boundary.
function run(args) {
  return new Promise((resolve, reject) => {
    const child = execFile(existsSync(binary) ? binary : 'dreamina-canvas.exe',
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
    if (args[0]==='operation' && args[1]==='wait') {
      waiting.add(child)
      child.once('exit',()=>waiting.delete(child))
    }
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
  return { ...mediaLink(file), name: path.basename(file), type }
}

function mediaLink(file) {
  const id = createHash('sha256').update(file).digest('hex')
  files.set(id, file)
  return { id, url: 's2p://workbench/media/' + id }
}

async function scan(folder, force) {
  if (!folder || !existsSync(folder)) return []
  const {mtimeMs} = await fs.stat(folder)
  if (!force && directory?.folder===folder && directory.mtimeMs===mtimeMs) return directory.files
  const entries = await fs.readdir(folder, { withFileTypes: true })
  directory = {folder,mtimeMs,files:entries.filter(e => e.isFile()).map(e => register(path.join(folder, e.name))).filter(Boolean)}
  return directory.files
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
  await fs.mkdir(path.join(file, '图片'), {recursive:true})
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
    case 'imageModels': return (await run(['model','ls','--type=image','--refresh'])).items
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
      return { path: folder, manual, files: folder ? await scan(path.join(folder,'素材'),x.force) : [] }
    }
    case 'hash': {
      const file = files.get(x.id)
      const {size,mtimeMs} = await fs.stat(file)
      const cached = hashes.get(x.id)
      if (!x.force && cached?.size===size && cached.mtimeMs===mtimeMs) return cached.value
      const hash = createHash('sha256')
      for await (const data of createReadStream(file)) hash.update(data)
      const value = hash.digest('hex')
      hashes.set(x.id,{size,mtimeMs,value})
      return value
    }
    case 'nodes': return list(['node','ls',p,'--limit=50',...(x.materialsOnly?['--type=image','--type=audio']:[])], true)
    case 'details': {
      const details = []
      for (let i=0;i<x.ids.length;i+=10) {
        const result = await run(['node','show',p,...x.ids.slice(i,i+10).map(id=>'--node-id='+id)])
        for (const entry of result.nodes) {
          if (entry.node) details.push(entry.node)
          else if (entry.result!=='NOT_FOUND') throw Error(entry.errmsg || '节点读取失败')
        }
      }
      return details
    }
    case 'resources': {
      const links = {}
      for (const node of await command('details',x)) {
        const resource = node.resources.find(r=>r.status==='success')
        if (resource) links[node.nodeId] = resource.resourceId
      }
      return links
    }
    case 'show': return (await run(['node','show',p,n])).nodes[0].node
    case 'preview': {
      const file = await cache.fill(x,x.type === 'audio' ? 'preview.mp3' : 'preview.png').catch(()=>null)
      if (file) return mediaLink(file).url
      return (await run(['resource','download','--url-only',p,'--',x.resourceId])).downloadUrl
    }
    case 'upload': {
      const file = files.get(x.id)
      if (!file) throw Error('请点击素材库的「刷新目录和画布」')
      const args = ['resource','upload',p,'--file='+file,'--name='+x.title]
      if (fileTypes.image.includes(path.extname(file).slice(1).toLowerCase()) && !x.defer) args.push('--as-node')
      const resource = await run(args)
      if (resource.nodeId || x.defer) return resource
      return command('attach',{...x,resource})
    }
    case 'attach': {
      const {mediaType,resourceId} = x.resource
      if (!['image','audio'].includes(mediaType)) throw Error('不支持的素材类型')
      const {node} = await run(['node','create',mediaType,p,title,'--import-kind=local_upload','--resource-id='+resourceId])
      return {nodeId:node.nodeId,resourceId}
    }
    case 'image': {
      const {mode,model,ratio,resolution,background,prompt,outputCount,refs}=x.settings
      const args=['node',x.nodeId?'edit':'create','image',p,title,'--mode='+mode,'--model='+model,
        '--prompt='+prompt,'--count='+outputCount,...refs.map(r=>'--ref='+r)]
      if (ratio) args.push('--ratio='+ratio)
      if (resolution) args.push('--resolution='+resolution)
      if (background) args.push('--background='+background)
      if (x.nodeId) args.push(n)
      const {node}=await run(args)
      return {nodeId:node.nodeId,signature:JSON.stringify(node.generation)}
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
        if (JSON.stringify(fresh.subject)!==JSON.stringify(subject))
          return {state:'rejected',message:'消费主体已变更，请重新报价'}
        if (fresh.draft !== draft) {
          const ids = [x.nodeId,...x.references.map(r=>r.nodeId)]
          const nodes = await command('details',{...x,ids:[...new Set(ids)]})
          const video = nodes.find(node=>node.nodeId===x.nodeId)
          const s = video?.generation
          const same = x.kind==='image' ? JSON.stringify(s)===x.signature : s && JSON.stringify([video.title,s.mode,s.model,s.ratio,s.resolution,s.durationSeconds,s.outputCount,s.prompt])===x.signature
          if (!same || x.references.some(r=>nodes.find(node=>node.nodeId===r.nodeId)?.resources.find(v=>v.status==='success')?.resourceId!==r.resourceId))
            return {state:'rejected',message:'画布内容已变更，请重新同步'}
        }
        if (fresh.credits > credits) return {state:'repriced',quote:fresh}
        auth = await run(['node','confirm',p,n,'--credit-ceiling='+credits,'--yes'])
      } catch (error) {
        return {state:'rejected',message:error.message}
      }
      const result = await run(['node','run',p,n,'--submit-id='+x.submitId,'--credit-token='+auth.creditConfirmationToken])
      const item = result.items[0]
      return {state:item.state,message:item.error?.message}
    }
    case 'wait': return run(['operation','wait',p,'--interval=5s','--timeout=1h','--',x.submitId])
    case 'videoUrl': {
      const file = !x.remote && await cache.find(x,'preview.mp4')
      if (file) return mediaLink(file).url
      return (await run(['resource','download','--url-only',p,'--',x.resourceId])).downloadUrl
    }
    case 'clipboardImage': {
      const data=Buffer.from(x.bytes)
      const ext=data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' ? '.png' : data[0]===255 && data[1]===216 ? '.jpg' : ''
      if (!ext) throw Error('请粘贴 PNG 或 JPG 图片')
      const file=await cache.fill({projectId:x.projectId,resourceId:randomUUID()},'preview'+ext,data)
      return register(file)
    }
    case 'imageFile': {
      const file=files.get(x.id) || folders[x.id]
      if (!file || !existsSync(file)) throw Error('本地图片不存在，请重新选择')
      return register(file)
    }
    case 'downloadImage': {
      const root=folders[x.folder]
      if (!root) throw Error('请先选择项目目录')
      if (!x.title || /[<>:"/\\|?*\x00-\x1f]/.test(x.title)) throw Error('文件名包含不可用字符')
      const dir=path.join(root,x.adopt?'素材':'图片')
      await fs.mkdir(dir,{recursive:true})
      const cached=await cache.fill(x,'preview.png')
      const handle=await fs.open(cached,'r')
      const {buffer}=await handle.read(Buffer.alloc(12),0,12,0)
      await handle.close()
      const ext=buffer[0]===255 && buffer[1]===216 ? '.jpg' : buffer.toString('ascii',8,12)==='WEBP' ? '.webp' : '.png'
      if(x.adopt && ext==='.webp')throw Error('请将 WebP 转为 PNG 或 JPG 后关联')
      let name=x.title
      if (!x.adopt) while (existsSync(path.join(dir,name+ext))) name+='+'
      const file=path.join(dir,name+ext)
      await fs.copyFile(cached,file,x.adopt && x.overwrite ? 0 : fs.constants.COPYFILE_EXCL)
      return x.adopt ? register(file) : path.basename(file)
    }
    case 'frameSource': return mediaLink(await cache.fill(x,'preview.mp4')).url
    case 'cacheVideo': await cache.fill(x,'preview.mp4'); return
    case 'videoCover': {
      const file = await cache.find(x,'cover.jpg')
      return file && mediaLink(file).url
    }
    case 'saveVideoCover':
      if (!x.image.startsWith('data:image/jpeg;base64,') || x.image.length > 128*1024) throw Error('无效的视频缩略图')
      await cache.fill(x,'cover.jpg',Buffer.from(x.image.slice(23),'base64'))
      return
    case 'saveFrame':
    case 'openImages':
    case 'openMaterials':
    case 'openVideos':
    case 'downloadVideo': {
      const root = folders[x.folder]
      if (!root) throw Error('请先选择项目目录')
      const dir = path.join(root,op==='openImages' ? '图片' : op==='saveFrame' || op==='openMaterials' ? '素材' : '视频')
      await fs.mkdir(dir,{recursive:true})
      if (op==='openImages' || op === 'openVideos' || op==='openMaterials') {
        const error = await shell.openPath(dir)
        if (error) throw Error(error)
        return
      }
      if (op==='saveFrame') {
        if (!/^[0-9A-Za-z_-]+-[0-9]{6,}\+*$/.test(x.title)) throw Error('截帧名称无效')
        const bytes=Buffer.from(x.png)
        if (bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') throw Error('截帧图片无效')
        let name=x.title
        for (;;) {
          const file=path.join(dir,name+'.png')
          try {
            await fs.writeFile(file,bytes,{flag:'wx'})
            return {id:register(file).id,title:name}
          } catch (e) {
            if (e.code!=='EEXIST') throw e
            name+='+'
          }
        }
      }
      if (!/^[0-9A-Za-z_-]+$/.test(x.title)) throw Error('分镜编号无效')
      const cached = await cache.find(x,'preview.mp4',true)
      const tmp = cached || path.join(dir,randomUUID()+'.mp4')
      try {
        if (!cached) await run(['resource','download',p,'--output='+tmp,'--',x.resourceId])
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
      } finally { if (!cached) await fs.rm(tmp,{force:true}) }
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
  cache = require('./mediaCache.cjs')(path.join(app.getPath('temp'),'s2p-preview'),run)
  const dispatch = require('./canvasQueue.cjs')(command)
  if (existsSync(settingsPath)) folders = JSON.parse(await fs.readFile(settingsPath,'utf8'))
  ipcMain.handle('dreamina', (event, op, data) => {
    if (event.senderFrame.url !== home) throw Error('无效的工作台来源')
    return dispatch(op, data)
  })
}
