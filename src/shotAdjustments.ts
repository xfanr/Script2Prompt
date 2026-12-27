import { projectDocument,type Inline } from './shotDocument'
import { fromRows,rowsOf } from './shotEditing'
import { outputShotTiming,segmentTenths } from './precisionTiming'
import type { ShotDetail,DIALOGUE_SPEECH_RATES } from './types'

export type Adjustment='清空镜头说明'|'清除镜头预设'|'台词语速'|'演出时长'|'重置全部时长'

export function adjustShot(shot:ShotDetail,action:Adjustment,value=0){
  const copy:ShotDetail['content']=JSON.parse(JSON.stringify(shot.content))
  if(action==='清空镜头说明'||action==='清除镜头预设'){
    for(const header of copy){
      if(typeof header==='string'||header.type!=='shot'||header.hidden||!header.camera)continue
      const {text,...fields}=header.camera
      header.camera=action==='清空镜头说明'
        ? Object.keys(fields).length?fields:undefined
        : text?{text}:undefined
    }
    return copy
  }
  const rows=rowsOf(copy)
  const reset=action==='重置全部时长'
  const view=projectDocument(fromRows(rows))
  const segments=outputShotTiming(shot,view).rows.flatMap(row=>row.segments)
  const timing=new Map(view.timing.map(piece=>[piece.from,piece.node]))
  const lines=new Map<number,typeof rows[number]>()
  let start=0
  view.text.split('\n').forEach((line,i)=>{lines.set(start,rows[i]);start+=line.length+1})
  if(reset) for(const {header} of rows)if(header?.type==='shot')delete header.tenths
  for(const piece of segments){
    const node=timing.get(piece.start)
    if(node?.type==='dialogue'){
      if(reset||action==='台词语速'){
        node.speed=(reset?6:value) as typeof DIALOGUE_SPEECH_RATES[keyof typeof DIALOGUE_SPEECH_RATES]
        delete node.duration
      }
    }else if(reset||action==='演出时长'){
      const row=lines.get(view.text.lastIndexOf('\n',piece.start-1)+1)!
      if(!reset && !segmentTenths(piece.config) && row.header?.tenths===undefined)continue
      const duration=reset?2:segmentTenths(piece.config)?value:0
      if(row.header)delete row.header.tenths
      if(node){
        node.duration=duration
        delete node.count
      }else if(duration!==2){
        row.parts=[{type:'action',content:row.parts as Inline[],duration}]
      }
    }
  }
  return fromRows(rows)
}
