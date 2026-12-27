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
  history: z.array(z.object({resourceId:id, createdAt:z.number(), signature:z.string(), snapshot:snapshot.optional()})).optional(),
  task: z.object({submitId:id, nodeId:id, title:id, signature:id, snapshot:snapshot.optional()}).optional(),
})
export type VersionVideo = z.infer<typeof video>
export const canvasSchema = z.object({
  projectId: id, spaceId: id, model: id, ratio: id, resolution: id,
  materials: z.record(z.string(), z.object({
    nodeId: id, resourceId: id, fileHash: z.string().optional(),
  })),
  videos: z.record(z.string(), video).optional(),
  nodes: z.record(z.string(), z.object({ nodeId: id, signature: id })),
})
export type CanvasProject = z.infer<typeof canvasSchema>
