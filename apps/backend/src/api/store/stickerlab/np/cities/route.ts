import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isDirectoryAvailable, searchCities } from "../../../../../lib/np-directory"

/**
 * City search for checkout, from the local Nova Poshta directory.
 * `configured: false` means the directory is missing and the storefront falls
 * back to free text.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!isDirectoryAvailable()) {
    res.json({ configured: false, cities: [] })
    return
  }
  const q = String(req.query.q || "").trim().slice(0, 60)
  res.json({ configured: true, cities: searchCities(q) })
}
