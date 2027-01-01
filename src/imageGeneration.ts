import {watch} from 'vue'
import {desktop,errorText,invoke,useCanvas} from './canvas'
import type {CanvasProject,ImageBatch} from './canvasProject'
import type {EpisodeGroup} from './types'
import {notify} from './notification'

export function useImageTasks(canvas:ReturnType<typeof useCanvas>,groups:()=>EpisodeGroup[],save:()=>Promise<boolean>){
  const running=new Set<string>()
  async function wait(c:CanvasProject,b:ImageBatch){
    if(running.has(b.submitId))return
    running.add(b.submitId)
    b.state='pending'
    delete b.error
    try{
      const result=await invoke<{state:string;message?:string;resources?:{resourceId?:string;state:string;message?:string}[]}>('wait',{projectId:c.projectId,submitId:b.submitId})
      const resources=result.resources??[]
      b.results=resources.flatMap(r=>r.resourceId && ['success','succeeded'].includes(r.state)?[{resourceId:r.resourceId}]:[])
      if(b.results.length){
        b.state='done'
        if(b.results.length<b.settings.count)b.error='已生成 '+b.results.length+' / '+b.settings.count+' 张'
      }else if(['failed','rejected','canceled'].includes(result.state)){
        b.state='failed'
        b.error=result.state==='canceled'?'任务已取消':result.message||resources[0]?.message||'图片生成失败'
      }else throw Error('暂未取得图片结果')
    }catch(e){
      const node=await canvas.show(b.nodeId,c.projectId).catch(()=>undefined)
      const results=node?.resources.filter(r=>r.submitId===b.submitId && r.status==='success')??[]
      if(results.length){
        b.results=results.map(r=>({resourceId:r.resourceId}))
        b.state='done'
      }else{
        b.state='unknown'
        b.error=errorText(e)
      }
    }finally{running.delete(b.submitId)}
    if(b.state==='done')notify.success(b.title+' 已生成 '+b.results.length+' 张图片')
    await save()
  }
  if(desktop)watch(()=>[canvas.account.value?.spaceId,...groups().map(g=>g.dreamina)],()=>{
    for(const group of groups()){
      const c=group.dreamina
      if(!c||c.spaceId!==canvas.account.value?.spaceId)continue
      for(const b of c.images??[])if(b.state==='pending'||b.state==='unknown')void wait(c,b)
    }
  },{immediate:true})
  return wait
}
