const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = fs.mkdtempSync(path.join(os.tmpdir(),'s2p-bridge-'))
let imageArgs,opened,uploadArgs
let downloads=0, active=0, peak=0
let invoke, credits=12, submits=0, refuse=false,draft=2,subject='user',waitDone,killed=0
const video={nodeId:'v',title:'1-1-1',generation:{mode:'m2v',prompt:'test'}}
const asset={nodeId:'a',resources:[{status:'success',resourceId:'r'}]}
require.cache[require.resolve('electron')]={loaded:true,exports:{
  shell:{showItemInFolder:file=>{opened=file},openPath:async dir=>{opened=dir;return ''}},
  app:{getPath:()=>root},dialog:{showOpenDialog:async()=>({filePaths:[root]})},
  ipcMain:{handle:(_,fn)=>invoke=(op,data={})=>fn({senderFrame:{url:'test'}},op,data)}
}}
require('node:child_process').execFile=(_,args,options,done)=>{
  let data
  switch(args[3]){
    case 'quote':data={confirmable:true,totalMaxCredits:credits,draftVersion:draft,consumptionSubject:subject,items:[{}]};break
    case 'wait': {
      assert.equal(args[2],'operation')
      assert.ok(args.includes('--interval=5s'))
      assert.equal(args.at(-1),'submitted')
      const child=new (require('node:events').EventEmitter)()
      waitDone=()=>{child.emit('exit');done(null,JSON.stringify({ok:true,data:{state:'succeeded'}}),'')}
      child.kill=()=>{killed++;child.emit('exit');done(Error(),JSON.stringify({ok:false,error:{message:'stopped'}}),'')}
      return child
    }
    case 'show':
      data={nodes:[video,asset].map(node=>({node}))};break
    case 'upload':
      uploadArgs=args
      data={mediaType:'image',resourceId:'uploaded'}
      if(args.includes('--as-node'))data.nodeId='merged'
      break
    case 'create':
    case 'edit':
      imageArgs=args
      data={node:{nodeId:'attached',generation:{mode:'i2i'}}};break
    case 'confirm':
      if(refuse)return done(null,JSON.stringify({ok:false,error:{message:'refused'}}),'')
      data={creditConfirmationToken:'mock'};break
    case 'run':
      assert.ok(args.includes('--credit-token=mock'))
      submits++;data={items:[{state:'accepted'}]};break
    case 'download': {
      if(args.includes('--url-only')){data={downloadUrl:'https://remote/video'};break}
      const file=args.find(arg=>arg.startsWith('--output=')).slice(9)
      downloads++
      fs.writeFileSync(file,args.at(-1))
      if(!file.endsWith('.part'))break
      peak=Math.max(peak,++active)
      return setTimeout(()=>{
        active--
        done(null,JSON.stringify({ok:args.at(-1)!=='failed'}),'')
      },20)
    }
    default:throw Error(args[3])
  }
  done(null,JSON.stringify({ok:true,data}),'')
}
async function test(){
  fs.writeFileSync(path.join(root,'material-folders.json'),JSON.stringify({prior:root}))
  await require('../desktop/dreamina.cjs').setup('test')
  const old=path.join(root,'图片')
  fs.mkdirSync(old)
  fs.writeFileSync(path.join(old,'图片生成-001-01.png'),'legacy')
  const {id:folder}=await invoke('folder')
  assert.ok(!fs.existsSync(old))
  assert.equal(fs.readFileSync(path.join(root,'创作','图片生成-001-01.png'),'utf8'),'legacy')
  fs.mkdirSync(old)
  fs.writeFileSync(path.join(old,'keep.png'),'keep')
  await invoke('openVideos',{folder})
  assert.equal(opened,path.join(root,'视频'))
  await invoke('openMaterials',{folder})
  assert.equal(opened,path.join(root,'素材'))
  fs.writeFileSync(path.join(root,'old.jpg'),'old')
  fs.writeFileSync(path.join(root,'素材','new.jpg'),'new')
  const dialog=require('electron').dialog
  dialog.showOpenDialog=async()=>({filePaths:[path.join(root,'素材','new.jpg')]})
  await invoke('pick',{type:'image'})
  dialog.showOpenDialog=async options=>{
    assert.equal(options.defaultPath,path.join(root,'素材'))
    return {filePaths:[]}
  }
  await invoke('pick',{type:'audio'})
  await invoke('pick',{type:'image'})
  assert.deepEqual((await invoke('local',{folder,ids:[]})).files.map(f=>f.name),['new.jpg'])
  for(const serial of ['003','001','002']){
    const title='20-1-1A-'+serial
    const result=await invoke('downloadVideo',{folder,title,resourceId:'test'+serial})
    assert.deepEqual(result,{name:title+'.mp4',exists:false})
    assert.equal(fs.readFileSync(path.join(root,'视频',result.name),'utf8'),'test'+serial)
  }
  const legacyVideo='20-1-1++.mp4'
  fs.writeFileSync(path.join(root,'视频',legacyVideo),'old')
  const beforeLegacy=downloads
  assert.deepEqual(await invoke('downloadVideo',{folder,title:'20-1-1A-004',previous:legacyVideo,resourceId:'old'}),{name:legacyVideo,exists:true})
  assert.equal(opened,path.join(root,'视频',legacyVideo))
  assert.equal(downloads,beforeLegacy)
  const clip={projectId:'p',resourceId:'clip'}
  const other={...clip,projectId:'other'}
  assert.equal(await invoke('videoUrl',clip),'https://remote/video')
  downloads=0
  const fills=[clip,clip,other,{...clip,resourceId:'next'}].map(x=>invoke('cacheVideo',x))
  await Promise.all([...fills,invoke('downloadVideo',{...clip,folder,title:'1-1-1'})])
  assert.equal(peak,2)
  assert.equal(downloads,3)
  assert.equal(fs.readFileSync(path.join(root,'视频','1-1-1.mp4'),'utf8'),'clip')
  const local=await invoke('videoUrl',clip)
  assert.match(local,/^s2p:/)
  assert.equal(await invoke('frameSource',clip),local)
  assert.notEqual(await invoke('videoUrl',other),local)
  await invoke('preview',{...clip,type:'image'})
  await invoke('preview',{...clip,type:'audio'})
  await invoke('saveVideoCover',{...clip,image:'data:image/jpeg;base64,YQ=='})
  const cover=await invoke('videoCover',clip)
  assert.match(cover,/^s2p:/)
  const failed={...clip,resourceId:'failed'}
  await assert.rejects(invoke('cacheVideo',failed))
  assert.equal(await invoke('videoUrl',failed),'https://remote/video')
  await invoke('downloadVideo',{...failed,folder,title:'1-1-2'})
  const cache=path.join(root,'s2p-preview')
  const dir=path.join(cache,require('node:crypto').createHash('sha256').update('p:clip').digest('hex'))
  const names=['preview.mp4','preview.png','preview.mp3','cover-224.jpg']
  const day=86400000
  const age=days=>names.forEach(name=>fs.utimesSync(path.join(dir,name),new Date(),new Date(Date.now()-days*day)))
  age(6)
  const file=path.join(dir,names[0]),mtime=fs.statSync(file).mtimeMs
  downloads=0
  await require('../desktop/dreamina.cjs').setup('test')
  assert.equal(await invoke('videoUrl',clip),local)
  assert.equal(await invoke('videoCover',clip),cover)
  await invoke('cacheVideo',clip)
  for(const type of ['image','audio'])await invoke('preview',{...clip,type})
  assert.deepEqual(await invoke('downloadVideo',{...clip,folder,title:'1-1-1'}),{name:'1-1-1.mp4',exists:true})
  assert.equal(downloads,0)
  assert.equal(fs.statSync(file).mtimeMs,mtime)
  assert.ok(!fs.readdirSync(cache,{recursive:true}).some(name=>name.endsWith('.part')))
  fs.writeFileSync(path.join(dir,'original.png'),'original')
  age(7)
  assert.equal(await invoke('videoUrl',clip),local)
  await require('../desktop/dreamina.cjs').setup('test')
  assert.equal(await invoke('videoUrl',clip),'https://remote/video')
  assert.deepEqual(fs.readdirSync(dir),['original.png'])
  assert.ok(fs.existsSync(path.join(root,'视频','1-1-1.mp4')))
  const localImage=(await invoke('local',{folder,ids:[]})).files[0]
  const firstHash=await invoke('hash',localImage)
  assert.equal(await invoke('hash',localImage),firstHash)
  fs.writeFileSync(path.join(root,'素材','new.jpg'),'changed')
  assert.notEqual(await invoke('hash',localImage),firstHash)
  assert.equal((await invoke('upload',localImage)).nodeId,'merged')
  const resource=await invoke('upload',{...localImage,defer:true})
  assert.equal(resource.nodeId,undefined)
  assert.equal((await invoke('attach',{resource})).nodeId,'attached')
  const frame={folder,title:'图片-截取-14-1-2A-008533',png:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')}
  const saved=await invoke('saveFrame',frame)
  assert.equal(saved.title,frame.title)
  assert.equal((await invoke('saveFrame',frame)).title,frame.title+'+')
  assert.deepEqual(fs.readFileSync(path.join(root,'创作',frame.title+'.png')),frame.png)
  assert.equal((await invoke('upload',{projectId:'fixture',...saved})).nodeId,'merged')
  assert.ok(uploadArgs.includes('--name='+frame.title))
  await assert.rejects(invoke('saveFrame',{...frame,title:'../bad-000000'}),/名称无效/)
  await assert.rejects(invoke('saveFrame',{...frame,png:[1]}),/画面无效/)
  const result=invoke('wait',{submitId:'submitted'})
  waitDone()
  assert.equal((await result).state,'succeeded')
  const stopped=invoke('wait',{submitId:'submitted'})
  require('../desktop/dreamina.cjs').stopWaiting()
  await assert.rejects(stopped,/stopped/)
  assert.equal(killed,1)
  const quote=await invoke('quote')
  credits++
  const changed=await invoke('generate',{quote})
  assert.equal(changed.state,'repriced')
  assert.equal(changed.quote.credits,13)
  subject='other'
  assert.equal((await invoke('generate',{quote})).state,'rejected')
  subject='user'
  credits--;refuse=true
  assert.equal((await invoke('generate',{quote})).message,'refused')
  assert.equal(submits,0)
  refuse=false
  assert.equal((await invoke('generate',{quote})).state,'accepted')
  assert.equal(submits,1)
  draft++
  const request={quote,nodeId:'v',references:[{nodeId:'a',resourceId:'r'}],
    signature:JSON.stringify(['1-1-1','m2v',null,null,null,null,null,'test'])}
  assert.equal((await invoke('generate',request)).state,'accepted')
  video.generation.prompt='changed'
  assert.equal((await invoke('generate',request)).state,'rejected')
  video.generation.prompt='test'
  asset.resources[0].resourceId='other'
  assert.equal((await invoke('generate',request)).state,'rejected')
  assert.equal(submits,2)
  const settings={mode:'i2i',model:'seedream_5.5',ratio:'16:9',resolution:'1.5K',outputCount:2,refs:['node:b','res:a'],prompt:'{{node:b}}'}
  for(const nodeId of [undefined,'attached']){
    const created=await invoke('image',{projectId:'p',title:'图片生成-001',settings,nodeId})
    assert.equal(created.nodeId,'attached')
    assert.equal(imageArgs[3],nodeId?'edit':'create')
    assert.deepEqual(imageArgs.filter(a=>a.startsWith('--ref=')),['--ref=node:b','--ref=res:a'])
    assert.ok(imageArgs.includes('--count=2') && !imageArgs.includes('--run'))
  }
  await invoke('openCreations',{folder})
  assert.equal(opened,path.join(root,'创作'))
  const pic={folder,title:'图片-创作-001',projectId:'p',resourceId:'picture'}
  const savedPics=await Promise.all([invoke('downloadImage',pic),invoke('downloadImage',pic)])
  assert.deepEqual(savedPics.map(r=>r.exists),[false,true])
  assert.equal(savedPics[0].name,savedPics[1].name)
  const before=downloads
  assert.equal((await invoke('downloadImage',pic)).exists,true)
  assert.equal(downloads,before)
  assert.equal(fs.readFileSync(path.join(opened,pic.title+'.png'),'utf8'),'picture')
  assert.ok(!fs.existsSync(path.join(root,'素材',pic.title+'.png')))
  await assert.rejects(invoke('downloadImage',{...pic,title:'../test'}))
  const applied=await invoke('downloadImage',{...pic,adoptAs:'常服'})
  assert.equal(applied.name,'常服.png')
  assert.ok(fs.existsSync(path.join(root,'素材',applied.name)))
  assert.ok(!fs.existsSync(path.join(opened,pic.title+'.png')))
  assert.equal((await invoke('downloadImage',pic)).exists,false)
  fs.writeFileSync(path.join(opened,pic.title+'.png'),'changed')
  const fresh=await invoke('downloadImage',pic)
  assert.equal(fresh.name,pic.title+'+.png')
  assert.equal((await invoke('downloadImage',pic)).exists,true)
  await invoke('downloadImage',{...pic,adoptAs:'常服'})
  assert.equal(fs.readFileSync(path.join(opened,pic.title+'.png'),'utf8'),'changed')
  assert.ok(!fs.existsSync(path.join(opened,fresh.name)))
  const second={...pic,title:'图片-创作-002',resourceId:'another'}
  await invoke('downloadImage',{...second,adoptAs:'夏装'})
  assert.ok(!fs.existsSync(path.join(opened,second.title+'.png')))
  assert.equal(fs.readFileSync(path.join(root,'素材','夏装.png'),'utf8'),'another')
  await assert.rejects(invoke('downloadImage',{...pic,adoptAs:'../elsewhere'}))
  const legacy={...pic,title:'图片-创作-003',legacy:'图片生成-001-01',resourceId:'legacy'}
  assert.equal((await invoke('downloadImage',legacy)).exists,true)
  await invoke('downloadImage',{...legacy,adoptAs:'旧图'})
  assert.ok(!fs.existsSync(path.join(opened,legacy.legacy+'.png')))
  assert.equal(fs.readFileSync(path.join(old,'keep.png'),'utf8'),'keep')
  assert.ok(!(await invoke('local',{folder,ids:[],force:true})).files.some(f=>f.name.startsWith('图片-')))
  fs.writeFileSync(path.join(opened,'音频-截取-001.mp3'),'voice')
  const [voice]=await invoke('pickerFiles',{folder,type:'audio',creation:true})
  assert.equal(voice.name,'音频-截取-001.mp3')
  assert.equal((await invoke('pickerFiles',{folder,type:'audio'})).length,0)
  await assert.rejects(invoke('adoptCreation',{folder,id:voice.id,name:'../bad'}))
  await invoke('bind',{id:voice.id})
  const adopted=await invoke('adoptCreation',{folder,id:voice.id,name:'小明'})
  assert.equal(adopted.name,'小明.mp3')
  assert.equal((await invoke('local',{folder,ids:[voice.id]})).manual[0].name,adopted.name)
  assert.equal((await invoke('pickerFiles',{folder,type:'audio',creation:true})).length,0)
  assert.equal((await invoke('pickerFiles',{folder,type:'audio'}))[0].id,adopted.id)
  fs.writeFileSync(path.join(opened,'图片-截取-001.png'),'frame')
  const pickedFrame=(await invoke('pickerFiles',{folder,type:'image',creation:true})).find(f=>f.name==='图片-截取-001.png')
  const copy=await invoke('adoptCreation',{folder,id:pickedFrame.id,name:'夏装'})
  assert.equal(copy.name,'夏装-2.png')
  assert.equal(fs.readFileSync(path.join(root,'素材','夏装.png'),'utf8'),'another')
  assert.equal(fs.readFileSync(path.join(root,'素材',copy.name),'utf8'),'frame')
  const freshRoot=path.join(root,'new-project')
  fs.mkdirSync(path.join(freshRoot,'图片'),{recursive:true})
  require('electron').dialog.showOpenDialog=async()=>({filePaths:[freshRoot]})
  await invoke('folder')
  assert.ok(fs.existsSync(path.join(freshRoot,'图片')))
  assert.ok(fs.existsSync(path.join(freshRoot,'创作')))
  console.log('Video and image bridge OK')
}
test().finally(()=>{
  assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
  assert.ok(path.basename(root).startsWith('s2p-bridge-'))
  fs.rmSync(root,{recursive:true})
})
