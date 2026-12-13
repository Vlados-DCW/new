import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { isNovaPoshtaConfigured, searchWarehouses } from "../../../../../lib/nova-poshta"

/** Warehouse and parcel locker search inside a city. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!isNovaPoshtaConfigured()) {
    res.json({ configured: false, warehouses: [] })
    return
  }
  const cityRef = String(req.query.city_ref || "")
  if (!/^[0-9a-f-]{36}$/i.test(cityRef)) {
    res.json({ configured: true, warehouses: [] })
    return
  }
  const q = String(req.query.q || "").trim().slice(0, 60)
  res.json({ configured: true, warehouses: await searchWarehouses(cityRef, q) })
}
