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
    const writes=[]
    const model={model:'seedance_2.5',displayName:'即梦 Seedance 2.5',modes:[{name:'m2v',flags:[
      {flag:'--duration',min:4,max:15},{flag:'--ratio',values:['9:16']},{flag:'--resolution',values:['720p']},
    ],references:{max:4,types:[{mediaType:'audio',max:1},{mediaType:'image',max:3}]}}]}
    window.s2pDesktop={async canvas(op,x){
      switch(op){
        case 'version': return 'test'
        case 'account': return {spaceId:'space'}
        case 'models': return [{model:'vidu',displayName:'Vidu Q4',modes:[]},model,{...model,model:'seedance_2.6',displayName:'即梦 Seedance 2.6'}]
        case 'local': return {files,manual:[]}
        case 'hash': return 'hash'+x.id
        case 'nodes': return [...nodes.values()]
        case 'show': return nodes.get(x.nodeId)
        case 'upload': {
          const node={nodeId:'file'+x.id,resourceId:'asset'+x.id,title:x.title,type:files[x.id].type,status:'success'}
          nodes.set(node.nodeId,node)
          return node
        }
        case 'video': {
          const node={nodeId:x.nodeId||'video'+writes.length,title:x.title,generation:x.settings,type:'video'}
          nodes.set(node.nodeId,node)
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
    let canvas
    const app=createApp({setup(){
      canvas=provideCanvas(project,()=>plan,()=>{},async()=>true)
      return ()=>null
    }})
    app.mount(document.createElement('div'))
    await nextTick()
    await canvas.refreshAccount()
    check(canvas.models.value.map(m=>m.model).join(',')==='seedance_2.6,seedance_2.5,vidu','model order')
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
    const sync=async()=>{ await canvas.syncShot(shot,document.body,sync) }
    const prompt = plan.prompt
    plan.prompt += '[缺少的图.png]'
    await sync()
    check(canvas.missing.value?.items[0].name === '缺少的图' && !writes.length,'missing material dialog')
    plan.prompt = prompt
    const creating = canvas.missing.value.retry()
    check(canvas.operation.value?.mode === 'create' && canvas.operation.value.shotId === shot.id, 'creation loading')
    await creating
    check(!canvas.missing.value, "retry did not dismiss missing materials")
    check(writes[0].generation.prompt==='{{node:file0}}{{node:file1}}{{node:file0}}[字面量.png]','reference order')
    await sync()
    check(writes.length===1 && nodes.size===3,'duplicate sync')
    writes[0].generation.prompt='手动修改'
    plan.duration=6
    const update=sync()
    check(canvas.operation.value?.mode === 'update' && canvas.operation.value.shotId === shot.id, 'update loading')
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
    app.unmount()
  })
  console.log('Canvas checks passed')
} finally {
  await browser.close()
  await server.close()
}
