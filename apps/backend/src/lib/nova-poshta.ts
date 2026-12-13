/**
 * Minimal Nova Poshta API 2.0 client: city and warehouse search for checkout,
 * and creation of a TTN (express waybill) for a paid or cash-on-delivery order.
 *
 * Environment:
 *   NOVAPOSHTA_API_KEY          API key from the Nova Poshta business cabinet
 *   NP_SENDER_CITY_REF          Ref of the sender city
 *   NP_SENDER_WAREHOUSE_REF     Ref of the sender warehouse (where parcels are dropped off)
 *   NP_SENDER_PHONE             optional, defaults to the contact person's phone
 *   NP_PARCEL_WEIGHT            optional, kg, default 0.1
 *   NP_PARCEL_DESCRIPTION       optional, default "Наліпки"
 * The sender counterparty and contact person are read from the API key's account.
 */
const API_URL = "https://api.novaposhta.ua/v2.0/json/"

type NpResponse<T> = {
  success: boolean
  data: T[]
  errors: string[]
  warnings: string[]
}

export class NovaPoshtaError extends Error {}

export function isNovaPoshtaConfigured(): boolean {
  return Boolean(process.env.NOVAPOSHTA_API_KEY)
}

async function call<T>(
  modelName: string,
  calledMethod: string,
  methodProperties: Record<string, unknown>
): Promise<T[]> {
  const apiKey = process.env.NOVAPOSHTA_API_KEY
  if (!apiKey) {
    throw new NovaPoshtaError("NOVAPOSHTA_API_KEY is not set")
  }
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey, modelName, calledMethod, methodProperties }),
  })
  if (!res.ok) {
    throw new NovaPoshtaError(`Nova Poshta HTTP ${res.status}`)
  }
  const json = (await res.json()) as NpResponse<T>
  if (!json.success) {
    throw new NovaPoshtaError(
      (json.errors && json.errors.join("; ")) || "Nova Poshta request failed"
    )
  }
  return json.data
}

export type NpCity = { ref: string; name: string; area: string }
export type NpWarehouse = { ref: string; name: string; number: string }

export async function searchCities(query: string): Promise<NpCity[]> {
  const data = await call<{
    Ref: string
    Description: string
    AreaDescription: string
  }>("AddressGeneral", "getCities", { FindByString: query, Limit: "20", Page: "1" })
  return data.map((c) => ({
    ref: c.Ref,
    name: c.Description,
    area: c.AreaDescription,
  }))
}

export async function searchWarehouses(
  cityRef: string,
  query: string
): Promise<NpWarehouse[]> {
  const data = await call<{ Ref: string; Description: string; Number: string }>(
    "AddressGeneral",
    "getWarehouses",
    { CityRef: cityRef, FindByString: query, Limit: "50", Page: "1" }
  )
  return data.map((w) => ({ ref: w.Ref, name: w.Description, number: w.Number }))
}

type Sender = {
  ref: string
  contactRef: string
  phone: string
}

let cachedSender: Sender | null = null

async function getSender(): Promise<Sender> {
  if (cachedSender) {
    return cachedSender
  }
  const [counterparty] = await call<{ Ref: string }>(
    "CounterpartyGeneral",
    "getCounterparties",
    { CounterpartyProperty: "Sender", Page: "1" }
  )
  if (!counterparty) {
    throw new NovaPoshtaError("Sender counterparty not found for this API key")
  }
  const [contact] = await call<{ Ref: string; Phones: string }>(
    "CounterpartyGeneral",
    "getCounterpartyContactPersons",
    { Ref: counterparty.Ref, Page: "1" }
  )
  if (!contact) {
    throw new NovaPoshtaError("Sender contact person not found")
  }
  cachedSender = {
    ref: counterparty.Ref,
    contactRef: contact.Ref,
    phone: process.env.NP_SENDER_PHONE || contact.Phones,
  }
  return cachedSender
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  if (digits.startsWith("380")) {
    return digits
  }
  if (digits.startsWith("0") && digits.length === 10) {
    return "38" + digits
  }
  return digits
}

function today(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

export type TtnInput = {
  firstName: string
  lastName: string
  phone: string
  cityRef: string
  warehouseRef: string
  /** Declared value in UAH. */
  cost: number
  /** Amount the recipient pays on delivery, or 0 for prepaid orders. */
  codAmount: number
  orderNumber: string
}

export type TtnResult = { number: string; ref: string; estimatedDelivery?: string }

export async function createTtn(input: TtnInput): Promise<TtnResult> {
  const senderCity = process.env.NP_SENDER_CITY_REF
  const senderWarehouse = process.env.NP_SENDER_WAREHOUSE_REF
  if (!senderCity || !senderWarehouse) {
    throw new NovaPoshtaError(
      "Не вказано місто і відділення відправника (NP_SENDER_CITY_REF, NP_SENDER_WAREHOUSE_REF)"
    )
  }
  const sender = await getSender()
  const recipientPhone = normalizePhone(input.phone)

  const [recipient] = await call<{
    Ref: string
    ContactPerson: { data: { Ref: string }[] }
  }>("CounterpartyGeneral", "save", {
    CounterpartyType: "PrivatePerson",
    CounterpartyProperty: "Recipient",
    FirstName: input.firstName,
    LastName: input.lastName,
    MiddleName: "",
    Phone: recipientPhone,
  })
  const recipientContact = recipient?.ContactPerson?.data?.[0]?.Ref
  if (!recipient || !recipientContact) {
    throw new NovaPoshtaError("Could not create the recipient")
  }

  const weight = Number(process.env.NP_PARCEL_WEIGHT || "0.1")
  const props: Record<string, unknown> = {
    PayerType: "Recipient",
    PaymentMethod: "Cash",
    DateTime: today(),
    CargoType: "Parcel",
    Weight: String(weight),
    ServiceType: "WarehouseWarehouse",
    SeatsAmount: "1",
    Description: process.env.NP_PARCEL_DESCRIPTION || "Наліпки",
    Cost: String(Math.max(1, Math.round(input.cost))),
    CitySender: senderCity,
    Sender: sender.ref,
    SenderAddress: senderWarehouse,
    ContactSender: sender.contactRef,
    SendersPhone: normalizePhone(sender.phone),
    CityRecipient: input.cityRef,
    Recipient: recipient.Ref,
    RecipientAddress: input.warehouseRef,
    ContactRecipient: recipientContact,
    RecipientsPhone: recipientPhone,
    InfoRegClientBarcodes: input.orderNumber,
    OptionsSeat: [
      {
        volumetricWidth: "20",
        volumetricLength: "15",
        volumetricHeight: "2",
        weight: String(weight),
      },
    ],
  }
  if (input.codAmount > 0) {
    props.BackwardDeliveryData = [
      {
        PayerType: "Recipient",
        CargoType: "Money",
        RedeliveryString: String(Math.round(input.codAmount)),
      },
    ]
  }

  const [doc] = await call<{
    Ref: string
    IntDocNumber: string
    EstimatedDeliveryDate?: string
  }>("InternetDocument", "save", props)
  if (!doc) {
    throw new NovaPoshtaError("Nova Poshta returned no document")
  }
  return {
    number: doc.IntDocNumber,
    ref: doc.Ref,
    estimatedDelivery: doc.EstimatedDeliveryDate,
  }
}
