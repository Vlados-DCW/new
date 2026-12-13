/**
 * Ukrainian email templates for customer notifications. Each returns a
 * subject, plain text and simple HTML.
 */
type Item = { title: string; quantity: number; unit_price: number }
type Data = {
  display_id?: number
  total?: number
  payment_method?: string
  items?: Item[]
  first_name?: string
  city?: string
  warehouse?: string
  ttn?: string | null
}

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

function itemsHtml(items: Item[] = []) {
  return items
    .map(
      (it) =>
        `<tr><td style="padding:6px 0">${esc(it.title)}</td><td style="padding:6px 12px;white-space:nowrap">${it.quantity} шт</td><td style="padding:6px 0;text-align:right;white-space:nowrap">${it.unit_price * it.quantity} ₴</td></tr>`
    )
    .join("")
}

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4fbea;font-family:Arial,sans-serif;color:#0b1710">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<div style="font-size:22px;font-weight:800;margin-bottom:18px">Sticker<span style="color:#5fb800">Lab</span></div>
<div style="background:#fff;border-radius:16px;padding:24px">
<h1 style="font-size:20px;margin:0 0 14px">${title}</h1>${body}
</div>
<p style="font-size:12px;color:#6b7b6e;margin-top:16px">Це автоматичний лист від StickerLab. Питання — відповідайте на цей лист або пишіть нам у Viber.</p>
</div></body></html>`
}

export function renderTemplate(
  template: string,
  data: Data
): { subject: string; text: string; html: string } {
  const n = data.display_id
  const pay =
    data.payment_method === "card"
      ? "Оплата на картку: реквізити ми надішлемо у Viber після підтвердження."
      : "Оплата при отриманні (накладений платіж) у відділенні Нової пошти."
  const lines = (data.items || [])
    .map((it) => `- ${it.title} — ${it.quantity} шт, ${it.unit_price * it.quantity} ₴`)
    .join("\n")

  if (template === "order-shipped") {
    const ttn = data.ttn ? esc(data.ttn) : ""
    return {
      subject: `Замовлення #${n} відправлено`,
      text: `Вітаємо${data.first_name ? ", " + data.first_name : ""}!\n\nЗамовлення #${n} відправлено Новою поштою${
        data.ttn ? `.\nНомер ТТН: ${data.ttn}\nВідстежити: https://novaposhta.ua/tracking/?cargo_number=${data.ttn}` : "."
      }\n\nДякуємо, що обрали StickerLab!`,
      html: layout(
        `Замовлення #${n} відправлено 🚚`,
        `<p>Вітаємо${data.first_name ? ", " + esc(data.first_name) : ""}! Ваше замовлення вже їде Новою поштою${
          data.city ? ` до: ${esc(data.city)}, ${esc(data.warehouse)}` : ""
        }.</p>${
          ttn
            ? `<p style="font-size:18px">ТТН: <b>${ttn}</b></p><p><a href="https://novaposhta.ua/tracking/?cargo_number=${ttn}" style="color:#5fb800;font-weight:700">Відстежити посилку</a></p>`
            : ""
        }<p>Дякуємо, що обрали StickerLab!</p>`
      ),
    }
  }

  return {
    subject: `Замовлення #${n} прийнято`,
    text: `Вітаємо${data.first_name ? ", " + data.first_name : ""}!\n\nМи отримали замовлення #${n} на суму ${data.total} ₴.\n\n${lines}\n\nДоставка: Нова пошта, ${data.city ?? ""}, ${data.warehouse ?? ""}\n${pay}\n\nМи напишемо вам у Viber, щоб підтвердити замовлення.`,
    html: layout(
      `Замовлення #${n} прийнято ✅`,
      `<p>Вітаємо${data.first_name ? ", " + esc(data.first_name) : ""}! Ми отримали ваше замовлення.</p>
<table style="width:100%;border-collapse:collapse;font-size:14px">${itemsHtml(data.items)}
<tr><td colspan="2" style="padding-top:10px;border-top:1px dashed #d7f0bc"><b>Разом</b></td><td style="padding-top:10px;border-top:1px dashed #d7f0bc;text-align:right"><b>${data.total} ₴</b></td></tr></table>
<p><b>Доставка:</b> Нова пошта, ${esc(data.city)}, ${esc(data.warehouse)}</p>
<p>${pay}</p>
<p>Ми напишемо вам у <b>Viber</b>, щоб підтвердити замовлення.</p>`
    ),
  }
}
