// Each command runs at most one CLI process at a time. Long operation waits bypass this queue.
const limits = { upload:10, download:8, query:10, write:5, quote:8, generate:5, downloadVideo:4, cacheVideo:2 }
const groups = {
  preview:'download', downloadImage:'download', nodes:'query', show:'query', details:'query', resources:'query',
  attach:'write', image:'write', video:'write', removeUnused:'write',
}
const priority = { generate:0, preview:2, videoUrl:2, frameSource:2, downloadImage:2, downloadVideo:2, cacheVideo:4 }

module.exports = function canvasQueue(command) {
  const waiting = []
  const active = new Set()
  const uploads = new Map()
  function drain() {
    while (active.size < 16) {
      const index = waiting.findIndex(({group, node}) => {
        let count = 0, quoting = 0
        for (const job of active) {
          if (node && job.node === node) return false
          if (job.group === group) count++
          if (job.group === 'generate' || job.group === 'quote') quoting++
        }
        // Submission includes a fresh quote before credit confirmation.
        if ((group === 'generate' || group === 'quote') && quoting >= limits.quote) return false
        return count < (limits[group] ?? 16)
      })
      if (index < 0) return
      const [job] = waiting.splice(index, 1)
      active.add(job)
      command(job.op, job.data).then(job.resolve, job.reject).finally(() => {
        active.delete(job)
        drain()
      })
    }
  }
  function enqueue(op, data) {
    const group = op === 'upload' && !data.defer ? 'write' : groups[op] ?? op
    const rank = data?.background ? 4 : data?.batch ? 3 : priority[op] ?? 1
    const node = op === 'downloadImage' ? 'image:'+data.projectId+':'+data.resourceId
      : (group === 'write' || op === 'generate') && data?.nodeId
    return new Promise((resolve,reject) => {
      const next = waiting.findIndex(job => job.rank > rank)
      waiting.splice(next < 0 ? waiting.length : next, 0, {op,data,rank,group,node,resolve,reject})
      drain()
    })
  }
  return function dispatch(op, data) {
    if (['wait','local','hash','bind','pick','folder','drop','imageFile','videoCover','saveVideoCover','saveFrame','clipboardImage','open','openVideos','openCreations','openMaterials'].includes(op)) return command(op,data)
    if ((op === 'details' || op === 'resources') && data.ids.length > 10) {
      const batches = []
      for (let i=0; i<data.ids.length; i+=10) batches.push(enqueue(op,{...data,ids:data.ids.slice(i,i+10)}))
      return Promise.all(batches).then(parts => op === 'details' ? parts.flat() : Object.assign({},...parts))
    }
    if (op === 'upload' && data.defer) {
      const key = data.projectId + ':' + data.id
      if (!uploads.has(key)) uploads.set(key,enqueue(op,data).finally(()=>uploads.delete(key)))
      return uploads.get(key)
    }
    return enqueue(op,data)
  }
}
