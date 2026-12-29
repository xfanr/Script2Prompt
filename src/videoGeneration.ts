import { inject, provide, reactive, watch, type InjectionKey } from 'vue'
import { desktop, errorText, invoke, references, signature, useCanvas, type CanvasProject, type NodeDetail } from './canvas'
import type { VersionVideo, VideoSnapshot } from './canvasProject'
import type { EpisodeGroup, Shot } from './types'
import { activeShotVersion, shotDetailFields } from './shotVersions'
import { dialogueNodes } from './shotDocument'
import { canonicalJson } from './dataFiles'
import { createId } from './defaults'
import { notifyUndo, notify } from './notification'
import { useVideoDownloads } from './videoDownloads'

type Quote = {credits:number;draft:number;subject:unknown}
type Clip = NonNullable<VersionVideo['history']>[number]
type Job = NonNullable<VersionVideo['task']>
type Prepared = {references:{nodeId:string;resourceId:string}[];quote:Quote;projectId:string;nodeId:string;signature:string;files:string}
type Progress = {stage:number;sync?:string;prepared?:Prepared;failure?:'提交前中断'|'待查询生成结果'|'生成失败';error?:string;summary?:string;started?:number}
type Result = {state:string;quote?:Quote;submissionOutcome?:string;message?:string;resources?:{state:string;resourceId:string;message?:string}[]}
export const stages=['','同步中','报价中','报价就绪','提交中','生成中','等待同步']

function snapshotOf(shot:Shot, v:VersionVideo, group:EpisodeGroup):VideoSnapshot {
  const detail=JSON.parse(JSON.stringify(shotDetailFields(shot)))
  const translations=Array.from(dialogueNodes(detail.content), n=>group.translations[n.translationId ?? ''] ?? '')
  const {model,ratio,resolution,duration}=v
  return {detail,translations,model,ratio,resolution,duration}
}

function contentKey(snapshot:VideoSnapshot){
  const {content, ...fields}=snapshot.detail
  const copy=JSON.parse(JSON.stringify(content))
  for(const node of dialogueNodes(copy)) delete node.translationId
  return canonicalJson([fields,copy,snapshot.translations])
}

const generationKey: InjectionKey<ReturnType<typeof provideGeneration>> = Symbol('generation')
export const useGeneration = () => inject(generationKey)!

export function videoRecord(c:CanvasProject,id:string) {
  c.videos ??= {}
  c.videos[id] ??= {}
  return c.videos[id]
}

export function provideGeneration(canvas:ReturnType<typeof useCanvas>,groups:()=>EpisodeGroup[],save:()=>Promise<boolean>) {
  const progress = reactive<Record<string,Progress>>({})
  const downloads=useVideoDownloads(canvas)
  function changed(shot:Shot,v:VersionVideo, snapshot:VideoSnapshot) {
    return contentKey(snapshot)!==contentKey(snapshotOf(shot,v,canvas.project.value!))
  }
  function restore(shot:Shot,v:VersionVideo,snapshot:VideoSnapshot) {
    const group=canvas.project.value!, version=activeShotVersion(shot)
    const before=snapshotOf(shot,v,group)
    function apply(source:VideoSnapshot) {
      const detail=JSON.parse(JSON.stringify(source.detail)) as VideoSnapshot['detail']
      let i=0
      for(const node of dialogueNodes(detail.content)){
        const text=source.translations[i++]
        if((group.translations[node.translationId ?? ''] ?? '')!==text){
          node.translationId=createId('line')
          group.translations[node.translationId]=text
        }
      }
      Object.assign(version.detail ?? shot,shotDetailFields(detail))
      const {model,ratio,resolution,duration}=source
      Object.assign(v,{model,ratio,resolution,duration})
      if(!version.detail){
        shot.pendingDetection=null
        shot.autoSyncNotice=null
        shot.undoCharacters=null
      }
    }
    apply(snapshot)
    notifyUndo('已还原视频快照',()=>apply(before))
  }
  const playing = reactive<Record<string,boolean>>({})
  const covers = new Map<string,string>()
  function addClip(v:VersionVideo,clip:Clip) {
    if (v.discarded?.includes(clip.resourceId)) return
    const history=v.history ??= []
    const existing=history.find(r=>r.resourceId===clip.resourceId)
    if(existing){
      if(clip.snapshot) Object.assign(existing,{snapshot:clip.snapshot,signature:clip.signature})
      return
    }
    history.push(clip)
    history.sort((a,b)=>a.createdAt-b.createdAt)
  }
  async function history(c:CanvasProject,id:string) {
    const saved=c.nodes[id]
    if (!saved) return
    const remote=await canvas.show(saved.nodeId,c.projectId)
    if (!remote) return
    mergeHistory(c,id,remote)
    return remote
  }
  function mergeHistory(c:CanvasProject,id:string,remote:NodeDetail) {
    const v=videoRecord(c,id)
    for (const r of remote.resources) {
      if (r.status!=='success') continue
      if (r.coverUrl && !v.discarded?.includes(r.resourceId)) covers.set(c.projectId+':'+r.resourceId,r.coverUrl)
      const task=r.submitId && r.submitId===v.task?.submitId ? v.task : undefined
      addClip(v,{resourceId:r.resourceId,createdAt:Number(r.createdAt)||0,snapshot:task?.snapshot,
        signature:task?.signature ?? signature(remote.title,remote.generation)})
    }
  }

  function finish(c:CanvasProject,id:string,v:VersionVideo,job:Job,result:Result) {
    const resource=result.resources?.[0]
    if (resource && ['success','succeeded'].includes(resource.state) && resource.resourceId) {
      addClip(v,{resourceId:resource.resourceId,createdAt:Date.now(),signature:job.signature,snapshot:job.snapshot})
      if (!v.discarded?.includes(resource.resourceId)) {
        void invoke('cacheVideo',{projectId:c.projectId,resourceId:resource.resourceId}).catch(()=>{})
        v.selected=resource.resourceId
        playing[id]=true
      }
      delete progress[id]
      notify.success(job.title+' 视频已生成')
    } else {
      progress[id]={stage:0,failure:'生成失败',error:resource?.message || result.message || '生成失败'}
      notify.error(job.title+' · '+progress[id].error)
    }
    delete v.task
  }

  async function waitForVideo(c:CanvasProject,id:string) {
    const v=c.videos![id], job=v.task!
    job.started ??= Date.now()
    progress[id]={stage:5,started:job.started}
    try {
      const result=await invoke<Result>('wait',{projectId:c.projectId,submitId:job.submitId})
      const state=result.resources?.[0]?.state ?? result.state
      if (['success','succeeded','failed','canceled','rejected'].includes(state) || result.submissionOutcome==='rejected') {
        if (['success','succeeded'].includes(state) && !result.resources?.[0]?.resourceId) throw Error('未取得生成结果')
        return finish(c,id,v,job,result)
      }
      throw Error('尚未取得生成结果，请查询原任务')
    } catch (e) {
      // Expired operation records can still have a matching resource in node history.
      const node=await canvas.show(job.nodeId,c.projectId).catch(()=>undefined)
      const r=node?.resources.find(r=>r.submitId===job.submitId)
      if (r && ['success','failed','canceled'].includes(r.status))
        return finish(c,id,v,job,{state:r.status,resources:[{state:r.status,resourceId:r.resourceId}]})
      progress[id]={stage:0,failure:'待查询生成结果',error:errorText(e)}
    }
  }

  if (desktop) watch(()=>[canvas.account.value?.spaceId,...groups().map(g=>g.dreamina)],()=>{
    for(const group of groups()){
      const c=group.dreamina
      if (!c || c.spaceId!==canvas.account.value?.spaceId) continue
      for(const [id,v] of Object.entries(c.videos ?? {})) if(v.task && !progress[id]) void waitForVideo(c,id)
    }
  },{immediate:true})

  function materialKey(shot:Shot) {
    return JSON.stringify(references(canvas.plan(shot).prompt).map(item=>{
      const f=canvas.file(item)
      return [f?.id,f && canvas.hashes[f.id],canvas.link(item)?.resourceId]
    }))
  }

  function valid(shot:Shot,id:string,prepared:Prepared) {
    const c=canvas.config.value
    return c && canvas.connected.value && c.projectId===prepared.projectId && c.nodes[id]?.nodeId===prepared.nodeId &&
      activeShotVersion(shot).id===id && canvas.currentSignature(c,shot)===prepared.signature && materialKey(shot)===prepared.files
  }

  // Serialise node writes across shots. Only preparation can enter this queue.
  const queue: Array<()=>void>=[]
  watch([canvas.busy,canvas.missing],()=>{
    while(queue.length && !canvas.busy.value && !canvas.missing.value)queue.shift()!()
  })
  async function prepare(shot:Shot,anchor:Element) {
    const c=canvas.config.value
    if (!c || !canvas.connected.value) return canvas.configure()
    const id=activeShotVersion(shot).id
    const v=videoRecord(c,id)
    if (progress[id]?.stage) return
    if (v.task) return waitForVideo(c,id)
    if (canvas.busy.value) {
      progress[id]={stage:6}
      queue.push(()=>{
        delete progress[id]
        if(canvas.config.value===c && activeShotVersion(shot).id===id)void prepare(shot,anchor)
      })
      return
    }
    progress[id]={stage:1,sync:'检查'}
    try {
      const saved=await canvas.syncShot(shot,anchor,()=>prepare(shot,anchor),(done,total)=>{
        progress[id].sync=done<total ? done+'/'+total : '同步'
      },node=>mergeHistory(c,id,node))
      if (!saved) {progress[id]={stage:0,failure:'提交前中断',error:'缺少素材'};return}
      const {nodeId,signature:snapshot}=saved
      const target={nodeId,projectId:c.projectId}
      const files=materialKey(shot)
      const links=references(canvas.plan(shot).prompt).map(item=>{
        const {nodeId,resourceId}=canvas.link(item)!
        return {nodeId,resourceId}
      })
      progress[id]={stage:2}
      const quote=await invoke<Quote>('quote',target)
      const prepared={...target,signature:snapshot,files,quote,references:links}
      if(!valid(shot,id,prepared)) throw Error('内容已变更，请重新报价')
      progress[id]={stage:3,prepared}
    } catch(e) {
      const summary=progress[id].stage===1?'同步失败':'报价失败'
      progress[id]={stage:0,failure:'提交前中断',summary,error:errorText(e)}
    }
  }

  async function submit(shot:Shot) {
    const id=activeShotVersion(shot).id
    const prepared=progress[id]?.prepared
    if(progress[id]?.stage!==3 || !prepared)return
    if(!valid(shot,id,prepared)){delete progress[id];return}
    const c=canvas.config.value!,v=videoRecord(c,id)
    const {nodeId,projectId,signature:snapshot,quote}=prepared
    const title=canvas.plan(shot).title
    progress[id]={stage:4,prepared}
    try {
      const job={submitId:crypto.randomUUID(),started:Date.now(),nodeId,title,signature:snapshot,snapshot:snapshotOf(shot,v,canvas.project.value!)}
      v.task=job
      if (!await save()) {delete v.task;throw Error('无法保存提交记录')}
      const result=await invoke<Result>('generate',{nodeId,projectId,submitId:job.submitId,quote,signature:snapshot,references:prepared.references})
      if(result.state==='repriced'){
        delete v.task
        progress[id]={stage:3,prepared:{...prepared,quote:result.quote!}}
        notify.warning(title+' 报价已更新，请重新确认积分')
        return
      }
      if(result.state==='rejected') return finish(c,id,v,job,result)
      await waitForVideo(c,id)
    } catch(e) {
      if(v.task) return waitForVideo(c,id)
      progress[id]={stage:0,failure:'提交前中断',summary:'提交失败',error:errorText(e)}
    }
  }
  const api={progress,downloads,changed,restore,playing,covers,history,prepare,submit,valid}
  provide(generationKey,api)
  return api
}
