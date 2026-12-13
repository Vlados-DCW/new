import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { useState } from "react"

const PAYMENT: Record<string, string> = {
  cod: "Накладений платіж",
  card: "Оплата на картку (реквізити у Viber)",
}

/**
 * StickerLab block on the order page: payment choice, Viber, Nova Poshta
 * TTN with retry, one-click "Відправлено", and the customer's photos and
 * options for configurator items.
 */
const OrderStickerLabWidget = ({ data }: DetailWidgetProps<AdminOrder>) => {
  const meta = (data.metadata || {}) as Record<string, any>
  const [busy, setBusy] = useState<string | null>(null)

  const post = async (path: string, what: string) => {
    setBusy(what)
    try {
      const res = await fetch(`/admin/stickerlab/orders/${data.id}/${path}`, {
        method: "POST",
        credentials: "include",
      })
      const body = await res.json()
      if (!res.ok) {
        throw new Error(body.message || "Помилка")
      }
      if (path === "ttn" && !body.ttn) {
        throw new Error(body.error || "ТТН не створено")
      }
      toast.success(path === "ttn" ? `ТТН ${body.ttn}` : "Позначено як відправлене, клієнту надіслано лист")
      setTimeout(() => window.location.reload(), 800)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const shipped = (data.fulfillments || []).some((f: any) => f.shipped_at)
  const items = (data.items || []).filter((it: any) => it.metadata?.configurator)

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">StickerLab</Heading>
        {shipped ? <Badge color="green">Відправлено</Badge> : <Badge color="orange">Не відправлено</Badge>}
      </div>

      <div className="flex flex-col gap-y-2 px-6 py-4">
        <Row label="Оплата" value={PAYMENT[meta.payment_method] || "—"} />
        <Row label="Viber" value={meta.viber || "—"} />
        {meta.comment ? <Row label="Коментар" value={meta.comment} /> : null}
      </div>

      <div className="flex flex-col gap-y-3 px-6 py-4">
        <Text size="small" weight="plus">Нова пошта</Text>
        {meta.np_ttn ? (
          <div className="flex items-center justify-between gap-x-2">
            <Text size="large" weight="plus" className="font-mono">{meta.np_ttn}</Text>
            <a
              className="text-ui-fg-interactive txt-small"
              href={`https://novaposhta.ua/tracking/?cargo_number=${meta.np_ttn}`}
              target="_blank"
              rel="noreferrer"
            >
              Відстежити
            </a>
          </div>
        ) : (
          <>
            <Text size="small" className="text-ui-fg-error">
              ТТН не створено{meta.np_error ? `: ${meta.np_error}` : ""}
            </Text>
            <Button size="small" variant="secondary" isLoading={busy === "ttn"} onClick={() => post("ttn", "ttn")}>
              Створити ТТН
            </Button>
          </>
        )}
        {!shipped && (
          <Button size="small" isLoading={busy === "ship"} onClick={() => post("ship", "ship")}>
            Відправлено — повідомити клієнта
          </Button>
        )}
      </div>

      {items.length > 0 && (
        <div className="flex flex-col gap-y-4 px-6 py-4">
          <Text size="small" weight="plus">Макети клієнта</Text>
          {items.map((it: any) => (
            <div key={it.id} className="flex flex-col gap-y-2">
              <Text size="small">{it.metadata.label || it.title}</Text>
              <div className="flex flex-wrap gap-2">
                {(it.metadata.files || []).map((url: string, i: number) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" title={`Фото ${i + 1}`}>
                    <img
                      src={url}
                      alt={`Фото ${i + 1}`}
                      className="h-20 w-20 rounded-md border object-cover"
                    />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Container>
  )
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="grid grid-cols-[96px_1fr] gap-x-2">
    <Text size="small" className="text-ui-fg-subtle">{label}</Text>
    <Text size="small">{value}</Text>
  </div>
)

export const config = defineWidgetConfig({
  zone: "order.details.side",
})

export default OrderStickerLabWidget
