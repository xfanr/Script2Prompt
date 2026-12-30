import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'

const server = await createServer({server:{host:'127.0.0.1',port:0}})
const browser = await chromium.launch({channel:'msedge'})
try {
  await server.listen()
  const page = await browser.newPage()
  for (const suite of ['scene-role','script-preparation','reference-names']) {
    await page.goto(server.resolvedUrls.local[0]+'tests/'+suite+'.html')
    await page.waitForFunction(()=>window.testResults)
    const {passed,total,results}=await page.evaluate(()=>window.testResults)
    console.log(suite,passed,total)
    assert.deepEqual(results.filter(r=>!r.passed),[])
  }
  await page.evaluate(async()=>{
    const {createApp,ref,nextTick}=await import('/node_modules/.vite/deps/vue.js')
    const check=(value,message)=>{if(!value) throw Error(message)}
    const files=['林晚.png','林晚.mp3','A.jpg','a.png'].map((name,i)=>({name,type:i===1?'audio':'image',id:String(i),url:name}))
    const nodes=new Map()
    const writes=[],progress=[]
    let active=0,peak=0,lists=0,details=0,failAudio=false,replacing=false
    const uploads=[]
    const model={model:'seedance_2.5',displayName:'即梦 Seedance 2.5',modes:[{name:'m2v',flags:[
      {flag:'--duration',min:4,max:15},{flag:'--ratio',values:['9:16']},{flag:'--resolution',values:['720p']},
    ],references:{max:4,types:[{mediaType:'audio',max:1},{mediaType:'image',max:3}]}}]}
    window.s2pDesktop={async canvas(op,x){
      switch(op){
        case 'version': return 'test'
        case 'account': return {spaceId:'space'}
        case 'imageModels':return ['Seedream 5.0 Flash','Anycook 1.0','Seedream 4.5','Seedream 5.5'].map(displayName=>({displayName}))
        case 'models': return [{model:'vidu',displayName:'Vidu Q4',modes:[]},model,{...model,model:'seedance_2.6',displayName:'即梦 Seedance 2.6'}]
        case 'local': return {files,manual:[]}
        case 'quote': return {credits:120}
        case 'hash': return 'hash'+x.id
        case 'nodes': lists++;return [...nodes.values()]
        case 'details': details++;return x.ids.map(id=>nodes.get(id)).filter(Boolean)
        case 'show': return nodes.get(x.nodeId)
        case 'upload': {
          peak=Math.max(peak,++active)
          await new Promise(resolve=>setTimeout(resolve,1))
          active--
          uploads.push(x.id)
          if(failAudio && x.id==='1')throw Error('音频上传失败')
          if(x.defer)return {resourceId:'asset'+x.id,mediaType:files[x.id].type}
        }
        case 'attach': {
          const node={nodeId:(replacing?'new':'file')+x.id,resourceId:'asset'+x.id,title:x.title,type:files[x.id].type,status:'success'}
          node.resources=[{resourceId:node.resourceId,status:'success'}]
          nodes.set(node.nodeId,node)
          return node
        }
        case 'removeUnused': return nodes.delete(x.nodeId)
        case 'video': {
          const node={nodeId:x.nodeId||'video'+writes.length,title:x.title,generation:x.settings,type:'video',resources:[]}
          nodes.set(node.nodeId,node)
          node.upstreamNodeIds=[...x.settings.prompt.matchAll(/\{\{node:([^}]+)\}\}/g)].map(m=>m[1])
          writes.push(node)
          return node
        }
        default: throw Error('unexpected command '+op)
      }
    }}
    const {provideCanvas,image,audio,key,emptyCanvas,validateVideo,durationValues}=await import('/src/canvas.ts')
    const project=ref({id:'test',dreamina:{...emptyCanvas(),projectId:'canvas',spaceId:'space'}})
    const shot={id:'shot-1',detailVersions:[{id:'a',detail:null}],content:[]}
    const plan={title:'1-1-1',duration:5,missing:0,prompt:'[林晚.png][林晚.mp3][林晚.png]\uE000字面量.png\uE001'}
    const {provideGeneration}=await import('/src/videoGeneration.ts')
    let canvas,gen
    const app=createApp({setup(){
      canvas=provideCanvas(project,()=>plan,()=>{},async()=>true)
      gen=provideGeneration(canvas,()=>[project.value],async()=>true)
      return ()=>null
    }})
    app.mount(document.createElement('div'))
    await nextTick()
    await canvas.refreshAccount()
    check(canvas.models.value.map(m=>m.model).join(',')==='seedance_2.6,seedance_2.5,vidu','model order')
    await canvas.loadImageModels()
    check(canvas.imageModels.value.map(m=>m.displayName).join(',')==='Seedream 5.5,Seedream 5.0 Flash,Seedream 4.5,Anycook 1.0','image model order')
    check(durationValues({flags:[{flag:'--duration',values:['12','4','7']}]}).join(',')==='4,7,12','discrete duration')
    check(durationValues({flags:[{flag:'--duration',min:5,max:10,step:2}]}).join(',')==='5,7,9','duration step')
    const refreshing = canvas.refresh()
    check(canvas.operation.value?.mode === 'refresh', 'refresh loading')
    await refreshing
    check(!canvas.busy.value, 'refresh did not finish')
    check(key(image(' 林晚(常服) '))===key(image('林晚（常服）')),'name normalization')
    check(canvas.state(image('A'))==='请选择文件','duplicate file')
    check(canvas.unavailable(image('林')),'no fuzzy match')
    check(canvas.file(audio('林晚')).id==='1','voice match')
    const sync=async()=>{ await canvas.syncShot(shot,document.body,sync,(done,total)=>progress.push([done,total])) }
    const prompt = plan.prompt
    plan.prompt += '[缺少的图.png]'
    await sync()
    check(canvas.missing.value?.items[0].name === '缺少的图' && !writes.length,'missing material dialog')
    plan.prompt = prompt
    const creating = canvas.missing.value.retry()
    check(canvas.busy.value, 'creation loading')
    await creating
    check(!canvas.missing.value, "retry did not dismiss missing materials")
    check(writes[0].generation.prompt==='{{node:file0}}{{node:file1}}{{node:file0}}[字面量.png]','reference order')
    check(peak===2,'two uploads at a time')
    check(JSON.stringify(progress)==='[[0,2],[1,2],[2,2]]','upload progress')
    const before=lists
    await sync()
    check(lists===before && details===1,'reuse local index and batch linked nodes')
    check(writes.length===1 && nodes.size===3,'duplicate sync')
    writes[0].generation.prompt='手动修改'
    plan.duration=6
    const update=sync()
    check(canvas.busy.value, 'update loading')
    await new Promise(resolve=>setTimeout(resolve,20))
    check(canvas.conflict.value,'conflict not detected')
    canvas.conflict.value.resolve(false)
    await update.then(()=>{throw Error('expected canceled update')},e=>check(e.message==='已保留云端修改','conflict dismissed'))
    check(writes.length===1,'manual edit overwritten')
    nodes.delete('video0')
    await canvas.refresh()
    check(!canvas.hasNode(shot),'deleted video')
    await sync()
    check(writes.length===2,'recreation')
    let blocked=false
    try{validateVideo([model],{...writes[1].generation,durationSeconds:16},[])}catch{blocked=true}
    check(blocked,'duration limit')
    const voice = audio('林晚')
    const saved = canvas.link(voice)
    canvas.applyFile(voice, null)
    await canvas.refresh()
    check(!canvas.file(voice) && !canvas.link(voice), 'removed voice auto-matched')
    check(nodes.has(saved.nodeId) && canvas.file(image('林晚')), 'unlink affected node or outfit')
    canvas.applyFile(voice, saved)
    check(canvas.link(voice).nodeId === saved.nodeId, 'voice re-link')
    const other={...shot,id:'shot-2',detailVersions:[{id:'b',detail:null}]}
    const first=gen.prepare(shot,document.body)
    const second=gen.prepare(other,document.body)
    check(gen.progress.a.stage===1 && gen.progress.b.stage===1,'independent shots must start together')
    await Promise.all([first,second])
    check(gen.progress.a.stage===3 && gen.progress.b.stage===3,'both quotes ready')
    nodes.delete('file0')
    nodes.delete('file1')
    uploads.length=0
    failAudio=true
    await sync().then(()=>{throw Error('expected upload failure')},e=>check(e.message==='音频上传失败','upload error'))
    check(canvas.link(image('林晚')) && !canvas.link(voice),'successful image preserved')
    failAudio=false
    await sync()
    check(uploads.join(',')==='0,1,1','retry only failed audio')
    nodes.delete('file0')
    nodes.delete('file1')
    uploads.length=0
    await Promise.all([sync(), canvas.syncShot(other,document.body,sync)])
    check(uploads.sort().join(',')==='0,1','shared image and audio should upload only once')
    nodes.delete('file0')
    nodes.delete('file1')
    failAudio=true
    uploads.length=0
    const batch=canvas.batch([image('林晚'),voice],'upload')
    await new Promise(resolve=>setTimeout(resolve,150))
    const retry=[...document.querySelectorAll('.canvas-errors button')].find(button=>button.textContent.includes('仅重试失败项'))
    check(retry && canvas.link(image('林晚')) && !canvas.link(voice),'batch keeps successful items and offers retry')
    failAudio=false
    retry.click()
    await batch
    check(uploads.join(',')==='0,1,1' && canvas.link(voice),'batch retries only failed item')
    plan.prompt=prompt+'[未关联.png]'
    await sync()
    plan.prompt=prompt
    await canvas.syncShot(other,document.body,sync)
    check(canvas.missing.value?.items[0].name==='未关联','other shot left missing dialog intact')
    await canvas.missing.value.retry()
    check(!canvas.missing.value,'missing retry clears dialog')
    replacing=true
    const config=project.value.dreamina
    const target=config.nodes.a.nodeId
    nodes.get('file0').downstreamNodeIds=nodes.get('file1').downstreamNodeIds=[target]
    canvas.hashes['0']='changed0'
    canvas.hashes['1']='changed1'
    await Promise.all([canvas.upload(config,image('林晚')),canvas.upload(config,voice)])
    check(nodes.get(target).generation.prompt==='{{node:new0}}{{node:new1}}{{node:new0}}[字面量.png]','shared downstream keeps both replacements')
    project.value.dreamina.images=[{nodeId:'generated'}]
    nodes.set('generated',{nodeId:'generated',type:'image',title:'测试服装',status:'success'})
    nodes.set('draft',{nodeId:'draft',type:'image',title:'图片生成-002',status:'success'})
    const titles=['图片-创作-002','图片-截取-15-1-2A-008533']
    for(const title of titles)nodes.set(title,{nodeId:title,type:'image',title,status:'success'})
    await canvas.refresh()
    check(titles.every(title=>!canvas.link(image(title))),'creation or capture auto-linked')
    check(!canvas.link(image('测试服装')) && !canvas.link(image('图片生成-002')),'generation history auto-linked')
    app.unmount()
  })
  console.log('Canvas checks passed')
} finally {
  await browser.close()
  await server.close()
}
