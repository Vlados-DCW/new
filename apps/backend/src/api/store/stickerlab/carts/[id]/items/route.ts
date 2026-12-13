import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { addToCartWorkflow } from "@medusajs/medusa/core-flows"
import {
  ConfigError,
  handleFor,
  parseConfig,
  priceFor,
  titleFor,
} from "../../../../../../lib/custom-products"
import type { CustomItemBody } from "../../../validators"

/**
 * Adds a configurator item (custom sticker, nickname sticker, logo print) to
 * the cart. The price is calculated here from the config, never taken from
 * the request.
 */
export async function POST(
  req: MedusaRequest<CustomItemBody>,
  res: MedusaResponse
) {
  const body = req.validatedBody
  let config
  try {
    config = parseConfig(body.config)
  } catch (e) {
    if (e instanceof ConfigError) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, e.message)
    }
    throw e
  }

  const backendUrl = (process.env.BACKEND_URL || "http://localhost:9000").replace(/\/$/, "")
  const files = (body.files || []).filter((url) =>
    url.startsWith(`${backendUrl}/static/`)
  )

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({
    entity: "product",
    filters: { handle: handleFor(config.kind) },
    fields: ["id", "variants.id"],
  })
  const variantId = (products[0] as any)?.variants?.[0]?.id
  if (!variantId) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Configurator product is missing"
    )
  }

  // A logo batch is one line priced for the whole run.
  const quantity = config.kind === "logo" ? 1 : body.quantity

  await addToCartWorkflow(req.scope).run({
    input: {
      cart_id: req.params.id,
      items: [
        {
          variant_id: variantId,
          quantity,
          title: titleFor(config),
          unit_price: priceFor(config),
          metadata: {
            configurator: config.kind,
            label: titleFor(config),
            config,
            files,
          },
        },
      ],
    },
  })

  const { data: carts } = await query.graph({
    entity: "cart",
    filters: { id: req.params.id },
    fields: ["id", "total", "items.*"],
  })
  res.json({ cart: carts[0] })
}
