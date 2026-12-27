import {createServer} from 'vite'
import assert from 'node:assert/strict'

const server=await createServer({server:{middlewareMode:true},appType:'custom'})
try{
  const {adjustShot}=await server.ssrLoadModule('/src/shotAdjustments.ts')
  const {canvasSchema}=await server.ssrLoadModule('/src/canvasProject.ts')
  const {createShotDetail}=await server.ssrLoadModule('/src/defaults.ts')
  const detail=createShotDetail()
  detail.content=[{type:'shot',camera:{scale:'特写',text:'看向窗外'},content:[
    {type:'paragraph',content:[
      {type:'action',duration:0,content:['抬头']},
      {type:'action',duration:3,count:2,content:['走到窗边']},
      {type:'dialogue',duration:4,speaker:'小明',translationId:'line',content:['你好。']},
    ]}
  ]}]
  const action=adjustShot(detail,'演出时长',1.5)[0].content[0].content
  assert.deepEqual(action.map(n=>n.duration),[0,1.5,4])
  assert.equal(action[1].count,undefined)
  assert.equal(detail.content[0].content[0].content[1].count,2)
  const speech=adjustShot(detail,'台词语速',8)[0].content[0].content
  assert.equal(speech[2].speed,8)
  assert.equal(speech[2].duration,undefined)
  assert.equal(speech[2].translationId,'line')
  assert.deepEqual(adjustShot(detail,'清空镜头说明')[0].camera,{scale:'特写'})
  assert.deepEqual(adjustShot(detail,'清除镜头预设')[0].camera,{text:'看向窗外'})
  const reset=adjustShot(detail,'重置全部时长')[0].content[0].content
  assert.deepEqual(reset.map(n=>n.duration),[2,2,undefined])
  assert.equal(reset[2].speed,6)
  const snapshot={detail,translations:['Hello.'],model:'test',duration:8}
  const config={projectId:'p',spaceId:'s',model:'model',ratio:'9:16',resolution:'720p',nodes:{},materials:{},
    videos:{A:{selected:'r1',history:[{resourceId:'r1',createdAt:1,signature:'abc',snapshot},{resourceId:'r2',createdAt:2,signature:'old'}]},
    B:{selected:'r3',task:{submitId:'t',nodeId:'n',title:'1-1-1B',signature:'other',snapshot}}}}
  assert.deepEqual(canvasSchema.parse(JSON.parse(JSON.stringify(config))),config)
  console.log('Shot adjustments, snapshot and selection persistence OK')
}finally{await server.close()}
