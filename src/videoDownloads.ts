import { reactive } from 'vue'
import { errorText, invoke, report, type useCanvas } from './canvas'
import { notify, notifyAction } from './notification'

type VideoInfo = {serial:number; createdAt:number}
export type DownloadItem = VideoInfo & { versionId:string; resourceId:string; title:string }

export function videoHint({serial,createdAt}:VideoInfo) {
  const time=createdAt ? new Date(createdAt<1e12 ? createdAt*1000 : createdAt).toLocaleString('zh-CN',{hour12:false}) : '时间未知'
  return '流水号 '+String(serial).padStart(3,'0')+' · 生成时间 '+time
}

export function useVideoDownloads(canvas:ReturnType<typeof useCanvas>) {
  const states=reactive(new Map<string,string>())
  const batch=reactive({running:false,completed:0,total:0,failed:0,stop:false})
  function key(item:DownloadItem){
    return JSON.stringify(['s2p.download',canvas.config.value?.projectId,item.versionId,item.resourceId])
  }
  function status(item:DownloadItem){
    const k=key(item)
    return states.get(k) ?? (localStorage.getItem(k)?'已下载':'未下载')
  }
  function target(){
    const folder=canvas.prefs.value.folder
    if(!folder){notify.warning('请先选择项目目录');canvas.configure();return}
    return {folder,projectId:canvas.config.value!.projectId}
  }
  function openFolder(){
    const dest=target()
    if(dest) void invoke('openVideos',dest).catch(report)
  }
  async function run(items:DownloadItem[],multiple=false){
    const dest=target()
    if(!dest || !items.length || (multiple && batch.running))return
    const openDirectory=()=>void invoke('openVideos',dest).catch(report)
    const tasks=items.filter(i=>!['下载中','等待下载'].includes(status(i))).map(item=>({item,k:key(item)}))
    if(!tasks.length)return
    if(multiple) Object.assign(batch,{running:true,completed:0,total:tasks.length,failed:0,stop:false})
    for(const {k} of tasks) states.set(k,'等待下载')
    let skipped=0
    const remaining=tasks.values()
    async function worker(){
      for(const {item,k} of remaining){
        if(multiple && batch.stop){states.delete(k);continue}
        states.set(k,'下载中')
        try{
          const version=/[A-Z]$/.test(item.title)?item.title:item.title+'A'
          const title=version+'-'+String(item.serial).padStart(3,'0')
          const {name,exists}=await invoke<{name:string;exists:boolean}>('downloadVideo',{
            ...dest,batch:multiple,title,resourceId:item.resourceId,previous:localStorage.getItem(k),
          })
          localStorage.setItem(k,name)
          states.set(k,'已下载')
          if(exists)skipped++
          else if(!multiple)notifyAction('已下载 · '+name,'打开目录',openDirectory)
        }catch(e){
          states.set(k,'下载失败')
          if(multiple)batch.failed++
          else notify.error(item.title+' 下载失败 · '+errorText(e))
        }
        if(multiple) batch.completed++
      }
    }
    await Promise.all(Array.from({length:Math.min(tasks.length,4)},worker))
    if(multiple){
      batch.running=false
      const message=(batch.stop?'已停止，':'')+'成功下载 '+(batch.completed-batch.failed-skipped)+' 条视频'+(skipped?'，跳过已有 '+skipped+' 条':'')
      const result=batch.failed ? message+'，失败 '+batch.failed+' 条' : message
      const type=batch.failed ? 'warning' : 'success'
      if(batch.completed>batch.failed)notifyAction(result,'打开目录',openDirectory,type)
      else notify[type](result)
    }
  }
  return {status,run,openFolder,batch}
}
