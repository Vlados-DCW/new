import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createTtn, isNovaPoshtaConfigured } from "./nova-poshta"
import {
  escapeTelegramHtml,
  isTelegramConfigured,
  sendTelegramMessage,
} from "./telegram"

export const PAYMENT_LABELS: Record<string, string> = {
  cod: "Накладений платіж (оплата при отриманні)",
  card: "Оплата на картку (реквізити у Viber)",
}

export type StickerOrder = {
  id: string
  display_id: number
  email: string
  total: number
  currency_code: string
  created_at: string
  metadata: Record<string, any> | null
  items: {
    title: string
    quantity: number
    unit_price: number
    metadata: Record<string, any> | null
  }[]
  shipping_address: {
    first_name: string
    last_name: string
    phone: string
    city: string
    address_1: string
  } | null
}

export async function loadOrder(
  container: MedusaContainer,
  id: string
): Promise<StickerOrder> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    filters: { id },
    fields: [
      "id",
      "display_id",
      "email",
      "total",
      "currency_code",
      "created_at",
      "metadata",
      "items.title",
      "items.quantity",
      "items.unit_price",
      "items.metadata",
      "shipping_address.first_name",
      "shipping_address.last_name",
      "shipping_address.phone",
      "shipping_address.city",
      "shipping_address.address_1",
    ],
  })
  if (!data[0]) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${id} not found`)
  }
  const order = data[0] as unknown as StickerOrder
  // Configurator lines keep their full description in metadata.label.
  order.items = (order.items || []).map((it) => ({
    ...it,
    title: (it.metadata?.label as string) || it.title,
  }))
  return order
}

async function mergeOrderMetadata(
  container: MedusaContainer,
  order: StickerOrder,
  patch: Record<string, unknown>
) {
  const orderService = container.resolve(Modules.ORDER)
  const metadata = { ...(order.metadata || {}), ...patch }
  await orderService.updateOrders(order.id, { metadata })
  order.metadata = metadata
}

/**
 * Creates the Nova Poshta TTN for an order and stores it in the order's
 * metadata (np_ttn, np_ttn_ref). A failure is stored as np_error so it shows
 * in the admin, where the TTN can be created again.
 */
export async function createOrderTtn(
  container: MedusaContainer,
  order: StickerOrder
): Promise<string | null> {
  const meta = order.metadata || {}
  if (meta.np_ttn) {
    return meta.np_ttn as string
  }
  if (!isNovaPoshtaConfigured()) {
    await mergeOrderMetadata(container, order, {
      np_error: "Нова пошта ще не підключена (немає API-ключа)",
    })
    return null
  }
  const addr = order.shipping_address
  try {
    if (!addr || !meta.np_city_ref || !meta.np_warehouse_ref) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "У замовленні немає міста або відділення Нової пошти"
      )
    }
    const total = Number(order.total)
    const ttn = await createTtn({
      firstName: addr.first_name,
      lastName: addr.last_name,
      phone: addr.phone,
      cityRef: meta.np_city_ref,
      warehouseRef: meta.np_warehouse_ref,
      cost: total,
      codAmount: meta.payment_method === "cod" ? total : 0,
      orderNumber: String(order.display_id),
    })
    await mergeOrderMetadata(container, order, {
      np_ttn: ttn.number,
      np_ttn_ref: ttn.ref,
      np_estimated_delivery: ttn.estimatedDelivery ?? null,
      np_error: null,
    })
    return ttn.number
  } catch (e) {
    await mergeOrderMetadata(container, order, {
      np_error: (e as Error).message,
    })
    return null
  }
}

function money(n: number): string {
  return `${Math.round(Number(n))} ₴`
}

export function orderTelegramHtml(order: StickerOrder): string {
  const e = escapeTelegramHtml
  const meta = order.metadata || {}
  const addr = order.shipping_address
  const lines = order.items.map((it) => {
    let line = `• ${e(it.title)} — ${it.quantity} × ${money(it.unit_price)}`
    const files = (it.metadata?.files as string[] | undefined) || []
    files.forEach((url, i) => {
      line += `\n   <a href="${e(url)}">фото ${i + 1}</a>`
    })
    return line
  })
  const parts = [
    `<b>Нове замовлення #${order.display_id}</b>`,
    `Сума: <b>${money(order.total)}</b>`,
    `Оплата: ${e(PAYMENT_LABELS[meta.payment_method] || "не вказано")}`,
    "",
    `<b>Клієнт:</b> ${e(addr ? `${addr.last_name} ${addr.first_name}` : "")}`,
    `Телефон: ${e(addr?.phone || "")}`,
    `Viber: ${e(meta.viber || addr?.phone || "")}`,
    `Email: ${e(order.email || "")}`,
    "",
    `<b>Нова пошта:</b> ${e(addr?.city || "")}, ${e(addr?.address_1 || "")}`,
    meta.np_ttn
      ? `ТТН: <code>${e(meta.np_ttn)}</code>`
      : `ТТН не створено: ${e(meta.np_error || "невідома причина")}`,
    "",
    "<b>Склад:</b>",
    ...lines,
  ]
  if (meta.comment) {
    parts.push("", `<b>Коментар:</b> ${e(String(meta.comment))}`)
  }
  return parts.join("\n")
}

export async function notifyTelegram(
  container: MedusaContainer,
  order: StickerOrder
) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const html = orderTelegramHtml(order)
  if (!isTelegramConfigured()) {
    logger.info(`[telegram not configured] order #${order.display_id}:\n${html}`)
    return
  }
  try {
    await sendTelegramMessage(html)
  } catch (e) {
    logger.error(`Telegram notification failed: ${(e as Error).message}`)
  }
}

export async function sendCustomerEmail(
  container: MedusaContainer,
  order: StickerOrder,
  template: "order-placed" | "order-shipped",
  extra: Record<string, unknown> = {}
) {
  if (!order.email) {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const notificationService = container.resolve(Modules.NOTIFICATION)
  try {
    await notificationService.createNotifications({
      to: order.email,
      channel: "email",
      template,
      data: {
        display_id: order.display_id,
        total: Math.round(Number(order.total)),
        payment_method: order.metadata?.payment_method,
        items: order.items.map((it) => ({
          title: it.title,
          quantity: it.quantity,
          unit_price: Math.round(Number(it.unit_price)),
        })),
        first_name: order.shipping_address?.first_name,
        city: order.shipping_address?.city,
        warehouse: order.shipping_address?.address_1,
        ttn: order.metadata?.np_ttn,
        ...extra,
      },
    })
  } catch (e) {
    logger.error(`Customer email failed: ${(e as Error).message}`)
  }
}
