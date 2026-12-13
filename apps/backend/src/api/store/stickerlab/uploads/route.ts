import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { uploadFilesWorkflow } from "@medusajs/medusa/core-flows"
import type { UploadBody } from "../validators"

const ALLOWED = ["image/png", "image/jpeg", "image/webp"]
const MAX_BYTES = 8 * 1024 * 1024

/**
 * Uploads customer photos for configurator items (base64 in JSON). Only
 * PNG/JPEG/WebP up to 8 MB each, at most 6 files per request.
 */
export async function POST(req: MedusaRequest<UploadBody>, res: MedusaResponse) {
  const files = req.validatedBody.files.map((f) => {
    if (!ALLOWED.includes(f.type)) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Дозволені лише PNG, JPG або WebP")
    }
    const content = f.data.replace(/^data:[^;]+;base64,/, "")
    if (Buffer.byteLength(content, "base64") > MAX_BYTES) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Фото більше 8 МБ")
    }
    const ext = f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg"
    return {
      filename: `customer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`,
      mimeType: f.type,
      content,
      access: "public" as const,
    }
  })
  const { result } = await uploadFilesWorkflow(req.scope).run({ input: { files } })
  res.json({ files: result.map((f) => ({ id: f.id, url: f.url })) })
}
