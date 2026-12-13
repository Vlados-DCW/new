import { MedusaContainer } from "@medusajs/framework"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"
import { DEFAULT_REGION_STORE_POLICIES } from "../lib/region-store-policies"
import { CUSTOM_PRODUCTS } from "../lib/custom-products"

/**
 * Initial StickerLab data: Ukraine region in UAH, one Nova Poshta shipping
 * option, the two catalog categories (moto and memes) with starter products,
 * and the hidden products used for configurator items (custom sticker,
 * nickname sticker, logo print), whose price the backend calculates.
 */
export default async function initial_data_seed({
  container,
}: {
  container: MedusaContainer
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT
  )

  logger.info("Seeding StickerLab store data...")
  const {
    result: [salesChannel],
  } = await createSalesChannelsWorkflow(container).run({
    input: {
      salesChannelsData: [
        { name: "StickerLab сайт", description: "Вітрина stickerlab" },
      ],
    },
  })

  const {
    result: [publishableApiKey],
  } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        { title: "StickerLab storefront", type: "publishable", created_by: "" },
      ],
    },
  })

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: { id: publishableApiKey.id, add: [salesChannel.id] },
  })

  await createStoresWorkflow(container).run({
    input: {
      stores: [
        {
          name: "StickerLab",
          supported_currencies: [{ currency_code: "uah", is_default: true }],
          default_sales_channel_id: salesChannel.id,
        },
      ],
    },
  })

  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "Україна",
          currency_code: "uah",
          countries: ["ua"],
          automatic_taxes: false,
          payment_providers: ["pp_system_default"],
          metadata: {
            ...DEFAULT_REGION_STORE_POLICIES,
            shipping_rate: 0,
            transit_days_min: 1,
            transit_days_max: 3,
          },
        },
      ],
    },
  })
  const region = regionResult[0]

  await createTaxRegionsWorkflow(container).run({
    input: [{ country_code: "ua", provider_id: "tp_system" }],
  })

  const { result: stockLocationResult } = await createStockLocationsWorkflow(
    container
  ).run({
    input: {
      locations: [
        {
          name: "StickerLab майстерня",
          address: { city: "Київ", country_code: "UA", address_1: "" },
        },
      ],
    },
  })
  const stockLocation = stockLocationResult[0]

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
  })

  const { data: shippingProfileResult } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })
  const shippingProfile = shippingProfileResult[0]

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: "Доставка Новою поштою",
    type: "shipping",
    service_zones: [
      {
        name: "Україна",
        geo_zones: [{ country_code: "ua", type: "country" }],
      },
    ],
  })

  await link.create({
    [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
    [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSet.id },
  })

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: "Нова пошта",
        price_type: "flat",
        provider_id: "manual_manual",
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: "Нова пошта",
          description:
            "До відділення або поштомату. Доставку оплачує отримувач за тарифами перевізника.",
          code: "nova-poshta",
        },
        prices: [
          { currency_code: "uah", amount: 0 },
          { region_id: region.id, amount: 0 },
        ],
        rules: [
          { attribute: "enabled_in_store", value: "true", operator: "eq" },
          { attribute: "is_return", value: "false", operator: "eq" },
        ],
      },
    ],
  })

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: stockLocation.id, add: [salesChannel.id] },
  })

  logger.info("Seeding StickerLab categories and products...")
  const { result: categories } = await createProductCategoriesWorkflow(
    container
  ).run({
    input: {
      product_categories: [
        {
          name: "Наліпки на мотоцикл",
          handle: "moto",
          is_active: true,
          rank: 0,
        },
        {
          name: "Наліпки з мемами",
          handle: "memes",
          is_active: true,
          rank: 1,
        },
      ],
    },
  })
  const motoId = categories.find((c) => c.handle === "moto")!.id
  const memesId = categories.find((c) => c.handle === "memes")!.id

  const catalog = [
    { title: "Полум'я на бак", handle: "moto-flame", icon: "🔥", price: 39, cat: motoId },
    { title: "Блискавка неон", handle: "moto-lightning", icon: "⚡", price: 35, cat: motoId },
    { title: "Череп дорожній", handle: "moto-skull", icon: "💀", price: 42, cat: motoId },
    { title: "Фінішний прапор", handle: "moto-flag", icon: "🏁", price: 29, cat: motoId },
    { title: "Жаба Пепе", handle: "meme-frog", icon: "🐸", price: 25, cat: memesId },
    { title: "Я в понеділок", handle: "meme-monday", icon: "🫠", price: 25, cat: memesId },
    { title: "Big Brain", handle: "meme-big-brain", icon: "🧠", price: 25, cat: memesId },
    { title: "Moai статуя", handle: "meme-moai", icon: "🗿", price: 25, cat: memesId },
  ]

  const productInput = (p: {
    title: string
    handle: string
    price: number
    description: string
    category_ids: string[]
    metadata: Record<string, unknown>
  }) => ({
    title: p.title,
    handle: p.handle,
    description: p.description,
    category_ids: p.category_ids,
    status: ProductStatus.PUBLISHED,
    shipping_profile_id: shippingProfile.id,
    sales_channels: [{ id: salesChannel.id }],
    metadata: p.metadata,
    options: [{ title: "Варіант", values: ["Стандарт"] }],
    variants: [
      {
        title: "Стандарт",
        sku: p.handle.toUpperCase(),
        manage_inventory: false,
        options: { Варіант: "Стандарт" },
        prices: [{ amount: p.price, currency_code: "uah" }],
      },
    ],
  })

  await createProductsWorkflow(container).run({
    input: {
      products: [
        ...catalog.map((p) =>
          productInput({
            title: p.title,
            handle: p.handle,
            price: p.price,
            description: "Вінілова наліпка з захистом від вологи та сонця.",
            category_ids: [p.cat],
            metadata: { icon: p.icon },
          })
        ),
        ...CUSTOM_PRODUCTS.map((p) =>
          productInput({
            title: p.title,
            handle: p.handle,
            price: p.base_price,
            description: p.description,
            category_ids: [],
            metadata: { configurator: true },
          })
        ),
      ],
    },
  })

  logger.info("Finished seeding StickerLab data.")
}
