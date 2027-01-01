import { z } from 'zod'
import { shotDocumentSchema } from './shotDocument'

const id = z.string().min(1)
const snapshot = z.object({
  detail: z.object({
    content: shotDocumentSchema, durationLimitSeconds: z.literal([15,30]), showOutputSeconds:z.boolean().optional(),
    referenceShotNumber:z.number().nullable(), referenceEpisodeId:z.string().nullable(),
    usePositionReference:z.boolean(), useReverseAngle:z.boolean(),
    scenes:z.array(z.object({
      id, name:z.string(), time:z.enum(['白天','深夜']), space:z.enum(['室内','室外','无']), statusText:z.string().optional(),
    })),
    characters:z.array(z.object({
      id, name:z.string(), characterId:z.string().nullable(), outfitId:z.string().nullable().optional(),
      includeVoice:z.boolean(), includeState:z.boolean(), includeAppearance:z.boolean().optional(),
      voiceOnly:z.boolean().optional(), statusText:z.string().optional(),
    })),
  }),
  translations:z.array(z.string()),
  model:id.optional(), ratio:id.optional(), resolution:id.optional(), duration:z.number().optional(),
})
export type VideoSnapshot = z.infer<typeof snapshot>
const video = z.object({
  selected:id.optional(),
  model: id.optional(), ratio: id.optional(), resolution: id.optional(), duration: z.number().int().positive().optional(),
  discarded: z.array(id).optional(),
  history: z.array(z.object({
    resourceId:id, createdAt:z.number(), signature:z.string(), snapshot:snapshot.optional(),
    serial:z.number().int().positive().optional(),
  })).transform(clips=>clips.sort((a,b)=>a.createdAt-b.createdAt)
    .map((clip,i)=>({...clip,serial:clip.serial ?? i+1}))).optional(),
  task: z.object({submitId:id, started:z.number().optional(), nodeId:id, title:id, signature:id, snapshot:snapshot.optional()}).optional(),
})
export type VersionVideo = z.infer<typeof video>
const imageOptions=z.object({model:id,ratio:z.string(),resolution:z.string(),background:z.string(),count:z.number().int().positive()})
export type ImageOptions=z.infer<typeof imageOptions>
export const defaultImageOptions:ImageOptions={model:'seedream_5.5',ratio:'16:9',resolution:'1.5K',count:2,background:'auto'}
const imageRef=z.object({id,name:id,nodeId:id.optional(),resourceId:id.optional(),fileId:id.optional()})
export type ImageRef=z.infer<typeof imageRef>
const imageDraft=z.object({prompt:z.string(),refs:z.array(imageRef),settings:imageOptions,nodeId:id.optional()})
export type ImageDraft=z.infer<typeof imageDraft>
export function imagePromptParts(draft:ImageDraft){
  return draft.prompt.split(/(\{\{ref:[\w-]+\}\})/).filter(Boolean).map(part=>
    draft.refs.find(r=>part==='{{ref:'+r.id+'}}')??part)
}
const imageBatch=imageDraft.extend({
  firstNumber:z.number().int().positive().optional(),
  nodeId:id,submitId:id,title:id,started:z.number(),state:z.enum(['pending','done','failed','unknown']),
  error:z.string().optional(),results:z.array(z.object({resourceId:id,discarded:z.boolean().optional(),adopted:z.string().optional()})),
})
export type ImageBatch=z.infer<typeof imageBatch> & {firstNumber:number}
export function nextImageNumber(images: ImageBatch[] = []) {
  const last=images.at(-1)
  return last ? last.firstNumber+Math.max(last.settings.count,last.results.length) : 1
}
export const imageTitle = (number:number) => '图片-创作-'+String(number).padStart(3,'0')

export const canvasSchema = z.object({
  projectId: id, spaceId: id, model: id, ratio: id, resolution: id,
  materials: z.record(z.string(), z.object({
    nodeId: id, resourceId: id, fileHash: z.string().optional(),
  })),
  imageDefaults:imageOptions.optional(),
  imageDraft:imageDraft.optional(),
  images:z.array(imageBatch).transform(batches=>{
    const images:ImageBatch[]=[]
    for(const b of batches) images.push({...b,firstNumber:b.firstNumber ?? nextImageNumber(images)})
    return images
  }).optional(),
  videos: z.record(z.string(), video).optional(),
  nodes: z.record(z.string(), z.object({ nodeId: id, signature: id })),
})
export type CanvasProject = z.infer<typeof canvasSchema>
