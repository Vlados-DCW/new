import { z } from "@medusajs/framework/zod"

export const CustomItemSchema = z.object({
  config: z.record(z.string(), z.unknown()),
  quantity: z.number().int().min(1).max(999).default(1),
  files: z.array(z.string().url()).max(10).optional(),
})
export type CustomItemBody = z.infer<typeof CustomItemSchema>

export const UploadSchema = z.object({
  files: z
    .array(
      z.object({
        type: z.string(),
        data: z.string().max(12 * 1024 * 1024),
      })
    )
    .min(1)
    .max(6),
})
export type UploadBody = z.infer<typeof UploadSchema>
