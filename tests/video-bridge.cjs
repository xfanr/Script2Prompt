const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const root = fs.mkdtempSync(path.join(os.tmpdir(),'s2p-bridge-'))
let invoke, credits=12, submits=0, refuse=false
require.cache[require.resolve('electron')]={loaded:true,exports:{
  shell:{openPath:async dir=>{assert.equal(dir,path.join(root,'视频'));return ''}},
  app:{getPath:()=>root},dialog:{showOpenDialog:async()=>({filePaths:[root]})},
  ipcMain:{handle:(_,fn)=>invoke=(op,data={})=>fn({senderFrame:{url:'test'}},op,data)}
}}
require('node:child_process').execFile=(_,args,options,done)=>{
  let data
  switch(args[3]){
    case 'quote':data={confirmable:true,totalMaxCredits:credits,draftVersion:2,items:[{}]};break
    case 'confirm':
      if(refuse)return done(null,JSON.stringify({ok:false,error:{message:'refused'}}),'')
      data={creditConfirmationToken:'mock'};break
    case 'run':
      assert.ok(args.includes('--credit-token=mock'))
      submits++;data={items:[{state:'accepted'}]};break
    case 'download':fs.writeFileSync(args.find(arg=>arg.startsWith('--output=')).slice(9),args.at(-1));break
    default:throw Error(args[3])
  }
  done(null,JSON.stringify({ok:true,data}),'')
}
async function test(){
  await require('../desktop/dreamina.cjs').setup('test')
  const {id:folder}=await invoke('folder')
  await invoke('openVideos',{folder})
  fs.writeFileSync(path.join(root,'old.jpg'),'old')
  fs.writeFileSync(path.join(root,'素材','new.jpg'),'new')
  assert.deepEqual((await invoke('local',{folder,ids:[]})).files.map(f=>f.name),['new.jpg'])
  for(const suffix of ['','+','++']){
    const title='20-1-1A'
    const name=await invoke('downloadVideo',{folder,title,resourceId:'test'+suffix})
    assert.equal(name,title+suffix+'.mp4')
  }
  assert.equal(fs.readFileSync(path.join(root,'视频','20-1-1A.mp4'),'utf8'),'test')
  const quote=await invoke('quote')
  credits++
  assert.equal((await invoke('generate',{quote})).state,'rejected')
  credits--;refuse=true
  assert.equal((await invoke('generate',{quote})).message,'refused')
  assert.equal(submits,0)
  refuse=false
  assert.equal((await invoke('generate',{quote})).state,'accepted')
  assert.equal(submits,1)
  console.log('Video bridge OK')
}
test().finally(()=>{
  assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
  assert.ok(path.basename(root).startsWith('s2p-bridge-'))
  fs.rmSync(root,{recursive:true})
})
