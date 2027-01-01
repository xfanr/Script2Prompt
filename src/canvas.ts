import { h, computed, inject, provide, reactive, ref, shallowReactive, shallowRef, watch, type ComputedRef, type InjectionKey } from 'vue'
import { ElMessageBox, ElNotification } from 'element-plus'
import { restoreLiteralShotReferences } from './shotBlocks'
import { imageTitle, type CanvasProject } from './canvasProject'
import { notify } from './notification'
import type { EpisodeGroup, Shot } from './types'
import { activeShotVersion } from './shotVersions'

export type Media = 'image' | 'audio'
export interface LocalFile { id: string; type: Media; name: string; url: string; creation?:boolean }
export interface Material { name: string; type: Media; voice?: string; reference?:boolean; edit?: () => void; onPick?: (value: FileChoice) => void }
export type { CanvasProject }
type Link = CanvasProject['materials'][string]
export type FileChoice = LocalFile | Link | null
type VideoLink = CanvasProject['nodes'][string]
export interface VideoSettings {
  mode: string; prompt: string; ratio: string; model: string; resolution: string; outputCount: number; durationSeconds: number
}
interface NodeInfo { nodeId: string; title: string; type: Media | 'video'; status: string }
export interface NodeDetail extends NodeInfo {
  resources: { resourceId: string; status: string; createdAt:number; submitId?:string; coverUrl?:string }[]
  generation?: VideoSettings & { writebackSupported?: boolean }
  upstreamNodeIds: string[]
  downstreamNodeIds: string[]
}
interface Spec {
  name: string
  flags: { flag: string; required?:boolean; values?: string[]; min?: number; max?: number; step?:number; maxLength?: number }[]
  references?: { max: number; types: {mediaType: string; max: number}[]; requireAnyOfTypes: string[] }
}
export interface Model { model: string; displayName: string; modes: Spec[] }
interface Account { name: string; space: string; spaceId: string; credits: string; vip: string }
// CLI publishes no release dates. Keep different model families in their supplied order.
function sortModels(items:Model[],preferred:string){
  const family=(m:Model)=>m.displayName.replace(/^即梦 /,'').replace(/\s+(?:[VQ]?\d|[A-Z]-).*/,'')
  const families=[...new Set([preferred,...items.map(family)])]
  const version=(m:Model)=>m.displayName.match(/\d+(?:\.\d+)*/)?.[0]??''
  return items.sort((a,b)=>families.indexOf(family(a))-families.indexOf(family(b))
    || version(b).localeCompare(version(a),'en',{numeric:true}))
}
export interface Plan { title: string; prompt: string; duration: number; missing: number }
export const desktop = globalThis.window?.s2pDesktop
export const invoke = <T = void>(op: string, data: object = {}): Promise<T> => desktop!.canvas(op, JSON.parse(JSON.stringify(data)))
export const image = (name: string): Material => ({ name, type: 'image' })
export const audio = (name: string): Material => ({ name, type: 'audio' })
export function key(item: Material) {
  return item.type + ':' + item.name.trim().replaceAll('(', '（').replaceAll(')', '）').toLowerCase()
}
export const basename = (name: string) => name.replace(/\.(?:jpe?g|png|wav|mp3|m4a|aac|flac|ogg)$/i, '')
export function outfit(name: string, note: string) {
  return note.trim() && note.trim() !== '原始' ? name + '（' + note.trim() + '）' : name
}
export function emptyCanvas(): CanvasProject {
  return {projectId:'',spaceId:'',model:'seedance_2.5',ratio:'9:16',resolution:'720p',materials:{},nodes:{}}
}
export function errorText(error: unknown) {
  return String(error).replace(/^.*?Error: (?:Error invoking remote method 'dreamina': Error: )?/, '')
}
export function report(error: unknown) { notify.error(errorText(error)) }
export function ratioBox(ratio: string) {
  const [w, h] = ratio.split(':').map(Number)
  const scale = 20 / Math.max(w, h)
  return { x: 12-w*scale/2, y: 12-h*scale/2, width: w*scale, height: h*scale }
}
export function specFor(model?: Model, mode = 'm2v') { return model?.modes.find(m => m.name === mode) }
export function resolutionOptions(spec: Spec | undefined) {
  return choices(spec, '--resolution').map(value => ({ value, label: value.toUpperCase() }))
}
export function choices(spec: Spec | undefined, flag: string) { return spec?.flags.find(f => f.flag === flag)?.values ?? [] }

const reference = /\[([^\[\]\r\n]+?)\.(png|jpg|jpeg|mp3|wav|m4a|aac|flac|ogg)\]/gi
function render(text: string, resolve: (item: Material) => string) {
  return text.replaceAll('{{', '\\{{').replace(reference, (_,name,ext) =>
    resolve(/^(png|jpe?g)$/i.test(ext) ? image(name) : audio(name)))
}
export function references(text: string) {
  const found = new Map<string,Material>()
  render(text, item => { found.set(key(item),item); return '' })
  return [...found.values()]
}
export function signature(title: string, s?: VideoSettings) {
  return JSON.stringify([title,s?.mode,s?.model,s?.ratio,s?.resolution,s?.durationSeconds,s?.outputCount,s?.prompt])
}
function settings(c: CanvasProject, plan: Plan, id:string): VideoSettings {
  const custom = c.videos?.[id]
  const prompt = restoreLiteralShotReferences(render(plan.prompt, item => '{{node:' + (c.materials[key(item)]?.nodeId ?? '') + '}}'))
  return { mode: references(plan.prompt).length ? 'm2v' : 't2v', model:custom?.model ?? c.model, ratio:custom?.ratio ?? c.ratio, resolution:custom?.resolution ?? c.resolution,
    durationSeconds:custom?.duration ?? plan.duration, outputCount:1, prompt }
}
export function durationValues(spec?: Spec) {
  const flag = spec?.flags.find(f => f.flag === '--duration')
  if (flag?.values?.length) return flag.values.map(Number).sort((a,b)=>a-b)
  if (!flag?.min || !flag.max) return []
  const values: number[] = []
  for (let n=flag.min; n<=flag.max; n+=flag.step ?? 1) values.push(n)
  return values
}
export function validateVideo(models: Model[], s: VideoSettings, refs: Material[]) {
  const spec = specFor(models.find(m => m.model === s.model), s.mode)
  if (!spec) throw Error('当前模型不支持该参考模式')
  if (!durationValues(spec).includes(s.durationSeconds)) throw Error('当前模型不支持 ' + s.durationSeconds + ' 秒')
  if (!choices(spec,'--ratio').includes(s.ratio) || !choices(spec,'--resolution').includes(s.resolution)) throw Error('请检查模型的比例和分辨率')
  const max = spec.flags.find(f => f.flag === '--prompt')?.maxLength
  if (max && s.prompt.length > max) throw Error('提示词超过 ' + max + ' 字')
  const rules = spec.references
  if (!rules) return
  if (refs.length > rules.max || (rules.requireAnyOfTypes?.length && !refs.some(item => rules.requireAnyOfTypes.includes(item.type)))) throw Error('参考素材数量或类型不符合模型要求')
  for (const type of ['image','audio']) {
    const limit = rules.types.find(t => t.mediaType === type)?.max ?? 0
    if (refs.filter(item => item.type === type).length > limit) throw Error((type === 'image' ? '图片' : '音频') + '上限为 ' + limit + ' 个')
  }
}

const canvasKey: InjectionKey<ReturnType<typeof provideCanvas>> = Symbol('canvas')
export const useCanvas = () => inject(canvasKey)!
export function provideCanvas(project: ComputedRef<EpisodeGroup | undefined>, makePlan: (shot:Shot, seconds?:number)=>Plan,
    configure:()=>void, save:()=>Promise<boolean>) {
  const account = ref<Account | null>(null)
  const version = ref('')
  const imageModels = shallowRef<Model[]>([])
  async function loadImageModels(){
    if (!imageModels.value.length && account.value) imageModels.value=sortModels(await invoke<Model[]>('imageModels'),'Seedream')
  }
  const models = shallowRef<Model[]>([])
  const loaded = ref(false)
  const refreshEpoch = ref(0)
  const nodes = shallowRef<NodeInfo[]>([])
  const local = shallowRef<LocalFile[]>([])
  const hashes = reactive<Record<string,string>>({})
  const config = computed(() => project.value?.dreamina)
  const storageKey = (id: string) => 's2p.media.' + id
  function readLocal(id: string): {folder?:string;bindings:Record<string,string>} {
    if (!desktop || !id) return {bindings:{}}
    return JSON.parse(localStorage.getItem(storageKey(id)) ?? '{"bindings":{}}')
  }
  const prefs = ref(readLocal(''))
  function store() { localStorage.setItem(storageKey(project.value!.id),JSON.stringify(prefs.value)) }
  const operation = ref<{mode:string}>()
  const preparing = ref(0)
  const busy = computed(() => !!operation.value || preparing.value > 0)
  const picker = ref<Material>()
  const blocked = shallowReactive(new Map<string,{items:Material[];retry:()=>Promise<void>}>())
  const missing = computed(() => {
    if (!blocked.size) return
    const jobs = [...blocked.values()]
    const items = new Map(jobs.flatMap(job=>job.items).map(item=>[key(item),item]))
    return { items:[...items.values()], async retry() {
      blocked.clear()
      await Promise.all(jobs.map(job=>job.retry()))
    }}
  })
  const grid = ref(!!desktop && localStorage.getItem('s2p.grid') === 'true')
  watch(grid,v => localStorage.setItem('s2p.grid',String(v)))
  const projectId = computed(() => config.value?.projectId)
  const connected = computed(() => projectId.value && account.value?.spaceId === config.value?.spaceId)
  const manual = shallowRef<LocalFile[]>([])
  const candidates = computed(() => {
    const map = new Map<string,LocalFile[]>()
    for (const f of local.value) {
      const k = key({name:basename(f.name),type:f.type})
      if (!map.has(k)) map.set(k,[])
      map.get(k)!.push(f)
    }
    return map
  })
  const cloud = computed(() => {
    const map = new Map<string,NodeInfo[]>()
    const generated = new Set(config.value?.images?.map(b=>b.nodeId))
    for (const node of nodes.value) if (!generated.has(node.nodeId) && node.nodeId!==config.value?.imageDraft?.nodeId && !/^(?:图片生成-\d+$|(?:图片|音频|视频)-(?:创作-\d+$|截取-))/.test(node.title) && node.status === 'success' && (node.type === 'image' || node.type === 'audio')) {
      const k = key({name:basename(node.title),type:node.type})
      if (!map.has(k)) map.set(k,[])
      map.get(k)!.push(node)
    }
    return map
  })
  const removed = 'removed'
  function file(item: Material) {
    const k = key(item)
    const id = prefs.value.bindings[k]
    if (id === removed) return
    const bound = manual.value.find(f => f.id === id)
    if (bound) return bound
    const matches = candidates.value.get(k)
    return matches?.length === 1 ? matches[0] : undefined
  }
  function link(item: Material) { return config.value?.materials[key(item)] }
  function state(item: Material) {
    const k = key(item), f = file(item), l = link(item)
    if (prefs.value.bindings[k] === removed) return '缺少素材'
    if (l) return f && hashes[f.id] && hashes[f.id] !== l.fileHash && (l.fileHash || prefs.value.bindings[k]) ? '待更新' : '已关联画布'
    if (!prefs.value.bindings[k] && (cloud.value.get(k)?.length ?? 0) > 1) return '请选择节点'
    if (f) return '待上传'
    return (candidates.value.get(k)?.length ?? 0) > 1 ? '请选择文件' : '缺少素材'
  }
  const unavailable = (item:Material) => !['已关联画布','待上传','待更新'].includes(state(item))
  async function refreshAccount() {
    imageModels.value=[]
    version.value = await invoke<string>('version')
    account.value = await invoke<Account|null>('account')
    const items = account.value ? await invoke<Model[]>('models') : []
    models.value = sortModels(items,'Seedance')
  }
  async function hash(f: LocalFile,force=false) {
    return hashes[f.id] = await invoke<string>('hash',{id:f.id,force})
  }
  async function refreshLocal(force=false, refs?:Material[]) {
    if (!project.value) return
    const owner = project.value.id
    const data = await invoke<{files:LocalFile[];manual:LocalFile[]}>('local',{force,folder:prefs.value.folder,ids:Object.values(prefs.value.bindings).filter(id=>id!==removed)})
    if (owner !== project.value?.id) return
    local.value = data.files
    manual.value = data.manual
    if (refs) {
      const inputs = new Map<string,LocalFile>()
      for (const item of refs) {
        const f=file(item), l=link(item)
        if(f && (!l || l.fileHash || prefs.value.bindings[key(item)])) inputs.set(f.id,f)
      }
      await Promise.all([...inputs.values()].map(f=>hash(f)))
      return
    }
    const linked = config.value?.materials
    if (!linked) return
    for (const [k,link] of Object.entries(linked)) {
      const manualId = prefs.value.bindings[k]
      const f = manualId ? manual.value.find(f=>f.id===manualId) : candidates.value.get(k)?.[0]
      if (f && (manualId || link.fileHash)) await hash(f,force)
    }
  }
  const show = (nodeId:string, id = projectId.value, background=false) => invoke<NodeDetail|undefined>('show',{nodeId,projectId:id,background})
  async function remoteLink(nodeId:string, id=projectId.value) {
    const node = await show(nodeId,id)
    const resource = node?.resources.find(r => r.status === 'success')
    if (!resource) throw Error('所选节点没有可用素材')
    return {nodeId,resourceId:resource.resourceId}
  }
  async function refreshCloud(refs?:Material[]) {
    const c = config.value
    if (!c?.projectId || !connected.value) return
    const list = await invoke<NodeInfo[]>('nodes',{projectId:c.projectId,materialsOnly:!!refs})
    if (config.value !== c) return
    const wanted=refs && new Set(refs.map(key))
    if (wanted) {
      nodes.value=[...nodes.value.filter(n=>n.type!=='image' && n.type!=='audio'),...list]
    } else {
      loaded.value = true
      nodes.value = list
      const ids = new Set(list.map(n=>n.nodeId))
      for (const [k,l] of Object.entries(c.materials)) if (!ids.has(l.nodeId)) delete c.materials[k]
    }
    const matches = [...cloud.value].filter(([k,items]) =>
      (!wanted || wanted.has(k)) && items.length === 1 && !c.materials[k] && !prefs.value.bindings[k])
    if (!matches.length) return
    const resources = await invoke<Record<string,string>>('resources', {projectId:c.projectId,ids:matches.map(([,items])=>items[0].nodeId)})
    if (config.value !== c) return
    for (const [k,[{nodeId}]] of matches) {
      if (resources[nodeId]) c.materials[k] ??= {nodeId,resourceId:resources[nodeId]}
    }
  }
  async function refreshMaterials(force=false) {
    await Promise.all([refreshLocal(force),refreshCloud()])
  }
  async function refresh() {
    operation.value = {mode:'refresh'}
    try { await refreshMaterials(true); refreshEpoch.value++ }
    finally { operation.value = undefined }
  }
  watch([() => project.value?.id,projectId], () => {
    blocked.clear()
    loaded.value = false
    nodes.value = []; local.value = []; manual.value = []
    prefs.value = readLocal(project.value?.id ?? '')
    if (desktop && project.value) refreshLocal().catch(report)
  },{immediate:true})
  watch([connected,projectId,() => project.value?.id], ([ok]) => {
    if (ok) refreshCloud().catch(report)
    else nodes.value = []
  })
  if (desktop) refreshAccount().catch(() => {})
  async function bind(item:Material, f:LocalFile) {
    if (item.type !== f.type) throw Error('文件类型与素材不符')
    if (item.reference) return choose(item,f)
    if (f.creation) {
      if (item.onPick) return choose(item,f)
      const original=basename(f.name)
      f=await invoke<LocalFile>('adoptCreation',{folder:prefs.value.folder,id:f.id,name:item.name})
      if (item.type==='image') for (const batch of config.value?.images??[]) {
        const result=batch.results.find((_,i)=>imageTitle(batch.firstNumber+i)===original)
        if (result) result.adopted=item.name
      }
      await refreshLocal()
    }
    await invoke('bind',{id:f.id})
    await hash(f)
    manual.value = [...manual.value,f]
    choose(item,f)
  }
  async function bindCloud(item:Material, nodeId:string) {
    choose(item,await remoteLink(nodeId))
  }
  function choose(item:Material, choice:FileChoice) {
    if (item.onPick) item.onPick(choice)
    else applyFile(item,choice)
    picker.value = undefined
  }
  function applyFile(item:Material, choice?:FileChoice) {
    if (choice === undefined) return
    if (choice && 'id' in choice && choice.creation) return bind(item,choice)
    const k = key(item)
    if (choice === null) {
      delete config.value?.materials[k]
      prefs.value.bindings[k] = removed
    } else if ('nodeId' in choice) {
      config.value!.materials[k] = choice
      delete prefs.value.bindings[k]
    } else {
      prefs.value.bindings[k] = choice.id
    }
    store()
  }
  function rename(a: Material,b: Material) {
    const from=key(a), to=key(b), c=config.value
    if (from === to) return
    if (c?.materials[from]) { c.materials[to] ??= c.materials[from]; delete c.materials[from] }
    const f=file(a)
    const id = prefs.value.bindings[from]
    if (id) {
      prefs.value.bindings[to] ??= id
      delete prefs.value.bindings[from]
      store()
    } else if (f && !prefs.value.bindings[to]) void bind(b,f).catch(report)
  }
  function previewSource(item:Material) {
    const f=file(item), l=link(item)
    return f && (!l || l.fileHash || prefs.value.bindings[key(item)] || !connected.value) ? f : l
  }
  async function preview(item:Material, source:FileChoice | undefined = previewSource(item)) {
    if (source && 'id' in source) return source.url + '?' + (hashes[source.id] ?? '')
    if (source && connected.value) return invoke<string>('preview',{projectId:projectId.value,resourceId:source.resourceId,type:item.type})
    return ''
  }
  function open(id=projectId.value) {
    if (id) void invoke('open',{projectId:id}).catch(report)
    else configure()
  }
  const planCache = new WeakMap<Shot,ComputedRef<Plan>>()
  function plan(shot:Shot) {
    if (!planCache.has(shot)) planCache.set(shot,computed(()=>{
      const base=makePlan(shot)
      const c=config.value
      if (!c) return base
      const custom=c.videos?.[activeShotVersion(shot).id]
      if (custom?.duration) return base
      const model=models.value.find(m=>m.model===(custom?.model ?? c.model))
      const mode=references(base.prompt).length ? 'm2v' : 't2v'
      const seconds=durationValues(specFor(model,mode)).find(s=>s>=base.duration)
      return seconds && seconds!==base.duration ? makePlan(shot,seconds) : base
    }))
    return planCache.get(shot)!.value
  }
  function hasNode(shot: Shot) {
    const saved = config.value?.nodes[activeShotVersion(shot).id]
    return !!saved && (!loaded.value || nodes.value.some(n => n.nodeId === saved.nodeId))
  }
  const conflict = shallowRef<{anchor:Element;title:string;resolve:(ok:boolean)=>void}>()
  // Keep the read, comparison and write of a shared downstream node together.
  const locks = new Map<string, Promise<void>>()
  async function exclusive<T>(id:string, work:()=>Promise<T>) {
    const previous=locks.get(id)
    let release!:()=>void
    const turn=new Promise<void>(resolve=>{release=resolve})
    locks.set(id,turn)
    if(previous) await previous
    try { return await work() }
    finally {
      release()
      if(locks.get(id)===turn)locks.delete(id)
    }
  }
  async function verifyRemote(remote: NodeDetail, saved:VideoLink, trigger?:Element) {
    if (remote.type !== 'video' || remote.generation?.writebackSupported === false) throw Error('该节点无法安全写回')
    if (signature(remote.title,remote.generation)!==saved.signature) {
      await exclusive('confirmation',async()=>{
        const anchor=trigger?.isConnected ? trigger : document.querySelector('.brand-tools')!
        const ok=await new Promise<boolean>(resolve=>{
          conflict.value={anchor,title:'即梦中的「'+remote.title+'」已修改，确认覆盖？',resolve}
        })
        conflict.value=undefined
        if (!ok) throw Error('已保留云端修改')
      })
    }
  }
  async function replace(c:CanvasProject,old:Link,next:Link) {
    const source=await show(old.nodeId,c.projectId)
    if (!source) return
    const linked=Object.values(c.nodes).filter(v=>source.downstreamNodeIds.includes(v.nodeId))
    for (const saved of linked) await exclusive(saved.nodeId,async()=>{
      const remote=await show(saved.nodeId,c.projectId)
      if (!remote?.generation) throw Error('无法读取关联视频')
      await verifyRemote(remote,saved)
      const {mode,model,ratio,resolution,outputCount,durationSeconds,prompt}=remote.generation
      const changed=prompt.replaceAll('{{node:'+old.nodeId+'}}','{{node:'+next.nodeId+'}}')
      if (mode!=='m2v' || changed===prompt) throw Error('存在无法自动替换的引用，已保留原素材')
      const updated={mode,model,ratio,resolution,outputCount,durationSeconds,prompt:changed}
      await invoke('video',{projectId:c.projectId,nodeId:saved.nodeId,title:remote.title,settings:updated})
      const check=await show(saved.nodeId,c.projectId)
      if (!check?.upstreamNodeIds.includes(next.nodeId) || check.upstreamNodeIds.includes(old.nodeId)) throw Error('素材引用更新失败，已保留旧节点')
      saved.signature=signature(remote.title,updated)
    })
  }
  type Uploaded = {resourceId:string;mediaType:Media}
  const uploads=new Map<string,Promise<void>>()
  function upload(c:CanvasProject,item:Material,batch=false) {
    const id=c.projectId+':'+key(item)
    const pending=uploads.get(id)
    if(pending)return pending
    const task=syncMaterial(c,item,batch).finally(()=>uploads.delete(id))
    uploads.set(id,task)
    return task
  }
  async function syncMaterial(c:CanvasProject,item:Material,batch:boolean) {
    const f=file(item), k=key(item), old=c.materials[k]
    if (!f) { if (old) return; throw Error('请关联「'+item.name+'」') }
    const fileHash=hashes[f.id] || await hash(f)
    if (old && (old.fileHash===fileHash || (!old.fileHash && !prefs.value.bindings[k]))) return
    const params={projectId:c.projectId,title:item.name,id:f.id,batch}
    const resource=await invoke<Uploaded>('upload',{...params,defer:true})
    if(config.value!==c || file(item)?.id!==f.id)throw Error('项目或素材已变更，请重试')
    const uploaded=await invoke<Link>('attach',{...params,resource})
    const next={nodeId:uploaded.nodeId,resourceId:uploaded.resourceId,fileHash}
    if (old && !Object.entries(c.materials).some(([other,l])=>other!==k && l.nodeId===old.nodeId)) await replace(c,old,next)
    c.materials[k]=next
    nodes.value=[...nodes.value,{...next,title:item.name,type:item.type,status:'success'}]
    if (old && await save() && !Object.values(c.materials).some(l=>l.nodeId===old.nodeId)) {
      const removed=await invoke<boolean>('removeUnused',{projectId:c.projectId,nodeId:old.nodeId})
      if (removed) nodes.value=nodes.value.filter(n=>n.nodeId!==old.nodeId)
      else notify.info('新素材已关联，旧节点仍被引用或已选择保留')
    }
  }
  function currentSettings(c:CanvasProject,shot:Shot) {
    return settings(c,plan(shot),activeShotVersion(shot).id)
  }
  function currentSignature(c:CanvasProject,shot:Shot) {
    return signature(plan(shot).title,currentSettings(c,shot))
  }
  type SyncProgress = (done:number,total:number)=>void
  async function submit(c:CanvasProject,shot:Shot,anchor:Element,retry:()=>Promise<void>,progress:SyncProgress,history?:(node:NodeDetail)=>void) {
    const value=plan(shot)
    if (value.missing) throw Error('还有 '+value.missing+' 行译文未填写')
    const refs=references(value.prompt)
    const id=activeShotVersion(shot).id
    const saved=c.nodes[id]
    const originalSignature=saved?.signature
    const original = new Map(refs.map(item=>[key(item),link(item)]))
    const ids=new Set([...original.values()].map(l=>l?.nodeId).filter((v):v is string=>!!v))
    if(saved)ids.add(saved.nodeId)
    const [details]=await Promise.all([
      ids.size ? invoke<NodeDetail[]>('details',{projectId:c.projectId,ids:[...ids]}) : [],
      refreshLocal(false,refs)
    ])
    if(config.value!==c || activeShotVersion(shot).id!==id)throw Error('分镜已切换')
    const byId=new Map(details.map(node=>[node.nodeId,node]))
    let lookup=!loaded.value
    for(const item of refs){
      const k=key(item),l=c.materials[k]
      if(l!==original.get(k))continue
      if(!l){
        if(!prefs.value.bindings[k])lookup=true
        continue
      }
      const node=byId.get(l.nodeId)
      if(!node){delete c.materials[k];lookup=true;continue}
      const resource=node.resources.find(r=>r.status==='success')
      if(!resource)throw Error('「'+item.name+'」暂无可用素材')
      if(l.resourceId!==resource.resourceId)l.resourceId=resource.resourceId
    }
    if(lookup)await refreshCloud(refs)
    if(config.value!==c || activeShotVersion(shot).id!==id || plan(shot)!==value)throw Error('分镜已切换或修改，请重试')
    const absent=refs.filter(unavailable)
    if (absent.length) {
      blocked.set(id,{items:absent,retry})
      return false
    }
    blocked.delete(id)
    validateVideo(models.value,currentSettings(c,shot),refs)
    const pending=refs.filter(item=>state(item)!=='已关联画布')
    let done=0
    progress(done,pending.length)
    const results=await Promise.allSettled(pending.map(async item=>{
      await upload(c,item)
      progress(++done,pending.length)
    }))
    const failed=results.find(result=>result.status==='rejected')
    if(failed)throw failed.reason
    return exclusive(saved?.nodeId ?? id,async()=>{
      if (config.value!==c || activeShotVersion(shot).id!==id || plan(shot)!==value) throw Error('分镜已切换或修改，请重试')
      const title=value.title, params=settings(c,value,id)
      const sig=signature(title,params)
      const remote=saved && (pending.length || saved.signature!==originalSignature ? await show(saved.nodeId,c.projectId) : byId.get(saved.nodeId))
      if (remote) {
        history?.(remote)
        if (signature(remote.title,remote.generation)===sig) {
          saved.signature=sig
          return true
        }
        await verifyRemote(remote,saved,anchor)
      }
      const result=await invoke<NodeDetail>('video',{projectId:c.projectId,nodeId:remote?.nodeId,title,settings:params})
      if(remote) saved.signature=sig
      else c.nodes[id]={nodeId:result.nodeId,signature:sig}
      nodes.value=[...nodes.value.filter(n=>n.nodeId!==result.nodeId),result]
      return true
    })
  }
  async function syncShot(shot:Shot, anchor:Element, retry:()=>Promise<void>, progress:SyncProgress=()=>{}, history?:(node:NodeDetail)=>void) {
    const c=config.value!
    const id=activeShotVersion(shot).id
    preparing.value++
    try {
      if (!await submit(c,shot,anchor,retry,progress,history)) return blocked.get(id)!.items
      return c.nodes[id]
    } finally { preparing.value-- }
  }
  async function batch(items: Material[], mode:string):Promise<void> {
    if (operation.value) return
    if (!connected.value) { configure(); return }
    const c=config.value!
    operation.value = {mode}
    let count=0, skipped=0, done=0
    const failed:Material[]=[]
    const errors:string[]=[]
    const progress=ref('正在检查素材')
    const note=items.length>1 ? ElNotification({message:()=>h('span',progress.value),duration:0,position:'bottom-left',showClose:true,customClass:'app-notification'}) : null
    try {
      await refreshMaterials()
      if(config.value!==c)return
      progress.value='正在处理 0 / '+items.length
      await Promise.all(items.map(async item=>{
        try {
          if (state(item)==='已关联画布') { skipped++;return }
          if (unavailable(item)) throw Error(state(item))
          await upload(c,item,true)
          count++
        } catch(e) {
          failed.push(item)
          errors.push(item.name+' · '+errorText(e))
        } finally { progress.value='正在处理 '+(++done)+' / '+items.length }
      }))
    } catch(e) { report(e);return }
    finally { note?.close(); operation.value=undefined }
    if(config.value!==c)return
    const summary='完成 '+count+' 项，跳过 '+skipped+' 项'
    if(failed.length){
      const retry=await ElMessageBox.confirm(errors.join('\n'),summary+'，失败 '+failed.length+' 项',{
        customClass:'canvas-errors',confirmButtonText:'仅重试失败项',cancelButtonText:'关闭',
      }).then(()=>true,()=>false)
      if(retry && config.value===c)await batch(failed,mode)
    } else notify.success(items.length===1 ? (count ? '已同步到即梦画布' : '画布节点已是最新') : summary)
  }
  const api={imageModels,loadImageModels,upload,project,refreshEpoch,conflict,activeId:computed(()=>project.value?.id),account,version,models,nodes,config,connected,prefs,busy,operation,picker,missing,clearMissing:()=>blocked.clear(),grid,refreshAccount,refresh,refreshLocal,refreshCloud,preview,previewSource,
    hashes,file,link,state,bind,bindCloud,applyFile,rename,hasNode,plan,currentSettings,currentSignature,syncShot,configure,show,open,batch,readLocal,storageKey,unavailable,store}
  provide(canvasKey,api)
  return api
}
