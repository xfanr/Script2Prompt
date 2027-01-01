const fs = require('node:fs/promises')
const { existsSync } = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

async function clean(root) {
  const cutoff = Date.now() - 7 * 86400000
  if (!existsSync(root)) return
  for (const entry of await fs.readdir(root,{withFileTypes:true})) {
    if (!entry.isDirectory() || !/^[a-f0-9]{64}$/.test(entry.name)) continue
    const dir = path.join(root,entry.name)
    const names = await fs.readdir(dir)
    let remaining = names.length
    for (const name of names) {
      if (!/^(preview\.(png|jpg|mp3|mp4)|cover(-224)?\.jpg)(\.part)?$/.test(name)) continue
      const file = path.join(dir,name)
      if (name.endsWith('.part') || (await fs.stat(file)).mtimeMs <= cutoff) {
        await fs.unlink(file).then(()=>remaining--,console.warn)
      }
    }
    if (!remaining) await fs.rmdir(dir)
  }
}

module.exports = function mediaCache(root,run) {
  const ready = clean(root).catch(console.warn)
  const pending = new Map()
  const queue = []
  let active = 0

  function location({projectId,resourceId},name) {
    const key = createHash('sha256').update(projectId + ':' + resourceId).digest('hex')
    return path.join(root,key,name)
  }

  async function find(x,name,wait=false) {
    await ready
    const file = location(x,name)
    if (wait && pending.has(file)) return pending.get(file).catch(()=>undefined)
    return existsSync(file) ? file : undefined
  }

  async function fill(x,name,data) {
    await ready
    const file = location(x,name)
    if (pending.has(file)) return pending.get(file)
    if (existsSync(file)) return file
    const video = name === 'preview.mp4'
    const task = (async()=>{
      if (video) {
        if (active === 2) await new Promise(resolve=>queue.push(resolve))
        else active++
      }
      await fs.mkdir(path.dirname(file),{recursive:true})
      const tmp = file+'.part'
      if (data) await fs.writeFile(tmp,data)
      else await run(['resource','download','--project-id='+x.projectId,'--output='+tmp,'--',x.resourceId])
      const now = new Date()
      await fs.utimes(tmp,now,now)
      await fs.rename(tmp,file)
      return file
    })().finally(()=>{
      pending.delete(file)
      if (video) {
        if (queue.length) queue.shift()()
        else active--
      }
    })
    pending.set(file,task)
    return task
  }

  return {find,fill}
}
