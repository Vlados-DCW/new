import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  createOrderTtn,
  loadOrder,
  notifyTelegram,
  sendCustomerEmail,
} from "../lib/order-processing"

/**
 * New order: create the Nova Poshta TTN, post the order to the Telegram
 * channel, and email the customer that the order was received.
 */
export default async function orderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const order = await loadOrder(container, data.id)
  await createOrderTtn(container, order)
  await notifyTelegram(container, order)
  await sendCustomerEmail(container, order, "order-placed")
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
