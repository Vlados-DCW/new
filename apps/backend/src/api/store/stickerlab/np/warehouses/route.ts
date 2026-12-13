import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import {
  isDirectoryAvailable,
  searchWarehouses,
  type WarehouseKind,
} from "../../../../../lib/np-directory"

/**
 * Branch or parcel locker search inside a city: `kind` is "branch" or
 * "postomat"; `q` is a number or part of the address.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!isDirectoryAvailable()) {
    res.json({ configured: false, warehouses: [] })
    return
  }
  const cityRef = String(req.query.city_ref || "")
  if (!/^[0-9a-f-]{36}$/i.test(cityRef)) {
    res.json({ configured: true, warehouses: [] })
    return
  }
  const kind = req.query.kind === "postomat" || req.query.kind === "branch"
    ? (req.query.kind as WarehouseKind)
    : undefined
  const q = String(req.query.q || "").trim().slice(0, 60)
  res.json({ configured: true, warehouses: searchWarehouses(cityRef, q, kind) })
}
