import {
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { CustomItemSchema, UploadSchema } from "./store/stickerlab/validators"

export default defineMiddlewares({
  routes: [
    {
      method: ["POST"],
      matcher: "/store/search",
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
    {
      method: ["POST"],
      matcher: "/store/stickerlab/carts/:id/items",
      middlewares: [validateAndTransformBody(CustomItemSchema)],
    },
    {
      method: ["POST"],
      matcher: "/store/stickerlab/uploads",
      bodyParser: { sizeLimit: "60mb" },
      middlewares: [validateAndTransformBody(UploadSchema)],
    },
  ],
})
