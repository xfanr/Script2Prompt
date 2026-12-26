import { z } from 'zod'

const id = z.string().min(1)
export const canvasSchema = z.object({
  projectId: id, spaceId: id, model: id, ratio: id, resolution: id,
  materials: z.record(z.string(), z.object({
    nodeId: id, resourceId: id, fileHash: z.string().optional(),
  })),
  nodes: z.record(z.string(), z.object({ nodeId: id, signature: id })),
})
export type CanvasProject = z.infer<typeof canvasSchema>
