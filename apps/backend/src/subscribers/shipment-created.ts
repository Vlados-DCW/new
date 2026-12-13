import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { loadOrder, sendCustomerEmail } from "../lib/order-processing"

/** Shipment created in the admin: email the customer the TTN. */
export default async function shipmentCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string; no_notification?: boolean }>) {
  if (data.no_notification) {
    return
  }
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: fulfillments } = await query.graph({
    entity: "fulfillment",
    filters: { id: data.id },
    fields: ["id", "order.id", "labels.tracking_number"],
  })
  const fulfillment = fulfillments[0] as any
  const orderId = fulfillment?.order?.id
  if (!orderId) {
    return
  }
  const order = await loadOrder(container, orderId)
  const ttn =
    fulfillment.labels?.[0]?.tracking_number || order.metadata?.np_ttn || null
  await sendCustomerEmail(container, order, "order-shipped", { ttn })
}

export const config: SubscriberConfig = {
  event: "shipment.created",
}
