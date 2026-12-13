import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import {
  createOrderFulfillmentWorkflow,
  createOrderShipmentWorkflow,
} from "@medusajs/medusa/core-flows"

/**
 * One-click "Відправлено": fulfills every remaining item and creates the
 * shipment with the order's TTN as the tracking number. The shipment.created
 * subscriber then emails the customer.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    filters: { id: req.params.id },
    fields: [
      "id",
      "metadata",
      "items.id",
      "items.quantity",
      "items.detail.fulfilled_quantity",
      "fulfillments.id",
      "fulfillments.shipped_at",
      "fulfillments.items.line_item_id",
      "fulfillments.items.quantity",
    ],
  })
  const order = data[0] as any
  if (!order) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  }
  const ttn = order.metadata?.np_ttn as string | undefined
  const labels = ttn
    ? [
        {
          tracking_number: ttn,
          tracking_url: `https://novaposhta.ua/tracking/?cargo_number=${ttn}`,
          label_url: "",
        },
      ]
    : []

  let fulfillment = (order.fulfillments || []).find((f: any) => !f.shipped_at)
  if (!fulfillment) {
    const items = (order.items || [])
      .map((it: any) => ({
        id: it.id,
        quantity:
          Number(it.quantity) - Number(it.detail?.fulfilled_quantity || 0),
      }))
      .filter((it: any) => it.quantity > 0)
    if (!items.length) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Замовлення вже відправлене"
      )
    }
    const { result } = await createOrderFulfillmentWorkflow(req.scope).run({
      input: { order_id: order.id, items, labels, no_notification: true },
    })
    fulfillment = { id: result.id, items: result.items }
  }

  await createOrderShipmentWorkflow(req.scope).run({
    input: {
      order_id: order.id,
      fulfillment_id: fulfillment.id,
      items: (fulfillment.items || []).map((it: any) => ({
        id: it.line_item_id,
        quantity: Number(it.quantity),
      })),
      labels,
    },
  })
  res.json({ shipped: true, ttn: ttn ?? null })
}
