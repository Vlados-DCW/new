import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createOrderTtn, loadOrder } from "../../../../../../lib/order-processing"

/** Creates the Nova Poshta TTN again for an order whose first attempt failed. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const order = await loadOrder(req.scope, req.params.id)
  const ttn = await createOrderTtn(req.scope, order)
  res.json({
    ttn,
    error: ttn ? null : order.metadata?.np_error ?? null,
    metadata: order.metadata,
  })
}
