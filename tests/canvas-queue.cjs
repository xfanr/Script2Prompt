const assert = require('node:assert/strict')
const queue = require('../desktop/canvasQueue.cjs')

async function test() {
  const jobs = []
  const dispatch = queue((op, data) => new Promise(resolve => jobs.push({op,data,resolve})))
  const tasks = Array.from({length:12},(_,i)=>dispatch('upload',{id:i,defer:true,batch:true}))
  assert.equal(jobs.length,10)
  assert.equal(dispatch('upload',{id:0,defer:true}),tasks[0])
  jobs[6].resolve()
  await new Promise(setImmediate)
  assert.equal(jobs[10].data.id,10)
  for(let i=0;i<6;i++)tasks.push(dispatch('video',{nodeId:i+1}))
  tasks.push(dispatch('video',{nodeId:1}),dispatch('quote',{}))
  assert.equal(jobs.length,17)
  tasks.push(dispatch('cacheVideo',{}),dispatch('generate',{nodeId:'other'}))
  const wait=dispatch('wait',{})
  assert.equal(jobs.at(-1).op,'wait')
  jobs.at(-1).resolve()
  await wait
  jobs[12].resolve()
  await new Promise(setImmediate)
  assert.equal(jobs.at(-1).op,'generate')
  jobs[13].resolve()
  await new Promise(setImmediate)
  assert.equal(jobs.at(-1).data.nodeId,6)
  assert.equal(jobs.filter(job=>job.data.nodeId===1).length,1)
  for(const job of jobs){
    job.resolve()
    await new Promise(setImmediate)
  }
  assert.equal(jobs.filter(job=>job.data.nodeId===1).length,2)
  await Promise.all(tasks)

  const releases=[]
  const priced=queue(()=>new Promise(resolve=>releases.push(resolve)))
  const submissions=Array.from({length:6},(_,i)=>priced('generate',{nodeId:i+1}))
  assert.equal(releases.length,5)
  const quotes=Array.from({length:4},()=>priced('quote',{}))
  assert.equal(releases.length,8)
  for(const release of releases){
    release()
    await new Promise(setImmediate)
  }
  assert.equal(releases.length,10)
  await Promise.all([...submissions,...quotes])

  const calls=[]
  const read=queue(async(op,{ids})=>{calls.push(ids.length);return ids})
  const ids=Array.from({length:24},(_,i)=>i)
  assert.deepEqual(await read('details',{ids}),ids)
  assert.deepEqual(calls,[10,10,4])
  console.log('Canvas queue OK')
}
test().catch(error=>{console.error(error);process.exitCode=1})
