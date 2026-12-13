import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isNovaPoshtaConfigured, searchCities } from "../../../../../lib/nova-poshta"

/** City search for checkout. `configured: false` means the storefront uses free text. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!isNovaPoshtaConfigured()) {
    res.json({ configured: false, cities: [] })
    return
  }
  const q = String(req.query.q || "").trim().slice(0, 60)
  if (q.length < 2) {
    res.json({ configured: true, cities: [] })
    return
  }
  res.json({ configured: true, cities: await searchCities(q) })
}
