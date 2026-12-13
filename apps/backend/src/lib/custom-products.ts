/**
 * Configurator products (custom sticker, nickname sticker, logo print).
 * Each one is a hidden product with a single variant; the cart line takes its
 * price from the functions below, so the storefront can never set its own.
 * The formulas match the calculators on the storefront.
 */
export type CustomKind = "custom" | "nick" | "logo"

export const CUSTOM_PRODUCTS: {
  kind: CustomKind
  title: string
  handle: string
  base_price: number
  description: string
}[] = [
  {
    kind: "custom",
    title: "Своя наліпка",
    handle: "custom-sticker",
    base_price: 29,
    description: "Наліпка з фото клієнта, розмір і ламінування на вибір.",
  },
  {
    kind: "nick",
    title: "Наліпка з ніком",
    handle: "nick-sticker",
    base_price: 29,
    description: "Смужка зі значком соцмережі та ніком.",
  },
  {
    kind: "logo",
    title: "Друк лого",
    handle: "logo-print",
    base_price: 150,
    description: "Тираж наліпок з логотипом клієнта.",
  },
]

export const NICK_SIZES: Record<number, { price: number; label: string }> = {
  60: { price: 29, label: "6×2 см" },
  90: { price: 39, label: "9×3 см" },
  120: { price: 49, label: "12×4 см" },
}

export const NICK_PLATFORMS = [
  "Instagram",
  "TikTok",
  "Telegram",
  "YouTube",
  "X",
  "Discord",
]

export type CustomConfig =
  | { kind: "custom"; size_cm: number; laminated: boolean }
  | {
      kind: "nick"
      nick: string
      platform: string
      size: number
      background: string
      ink: string
    }
  | {
      kind: "logo"
      shape: "circle" | "square"
      size_mm: number
      quantity: number
    }

export class ConfigError extends Error {}

function num(value: unknown, name: string): number {
  const n = Number(value)
  if (!Number.isFinite(n)) {
    throw new ConfigError(`Invalid ${name}`)
  }
  return n
}

/** Validates the config sent by the storefront and returns a clean copy. */
export function parseConfig(raw: Record<string, unknown>): CustomConfig {
  switch (raw.kind) {
    case "custom": {
      const size = num(raw.size_cm, "size_cm")
      if (size < 1 || size > 30) {
        throw new ConfigError("Розмір має бути від 1 до 30 см")
      }
      return {
        kind: "custom",
        size_cm: Math.round(size * 2) / 2,
        laminated: Boolean(raw.laminated),
      }
    }
    case "nick": {
      const size = num(raw.size, "size")
      if (!NICK_SIZES[size]) {
        throw new ConfigError("Невідомий розмір")
      }
      const nick = String(raw.nick ?? "")
        .trim()
        .replace(/^@/, "")
        .toLowerCase()
        .slice(0, 20)
      if (!nick) {
        throw new ConfigError("Вкажіть нік")
      }
      const platform = String(raw.platform ?? "")
      if (!NICK_PLATFORMS.includes(platform)) {
        throw new ConfigError("Невідома соцмережа")
      }
      return {
        kind: "nick",
        nick,
        platform,
        size,
        background: String(raw.background ?? "").slice(0, 40),
        ink: String(raw.ink ?? "").slice(0, 40),
      }
    }
    case "logo": {
      const size = num(raw.size_mm, "size_mm")
      if (size < 10 || size > 200) {
        throw new ConfigError("Розмір має бути від 10 до 200 мм")
      }
      const quantity = Math.round(num(raw.quantity, "quantity"))
      if (quantity < 10 || quantity > 5000) {
        throw new ConfigError("Тираж має бути від 10 до 5000 шт")
      }
      return {
        kind: "logo",
        shape: raw.shape === "square" ? "square" : "circle",
        size_mm: Math.round(size),
        quantity,
      }
    }
    default:
      throw new ConfigError("Unknown configurator kind")
  }
}

/** Unit price in UAH for one cart line of this config. */
export function priceFor(config: CustomConfig): number {
  switch (config.kind) {
    case "custom": {
      const sizeAddon = Math.max(0, (config.size_cm - 3) * 6)
      return Math.round(29 + sizeAddon + (config.laminated ? 15 : 0))
    }
    case "nick":
      return NICK_SIZES[config.size].price
    case "logo": {
      let unit = Math.max(1.5, 3 + (config.size_mm - 30) * 0.075)
      if (config.shape === "square") {
        unit *= 1.12
      }
      if (config.quantity >= 1000) {
        unit *= 0.55
      } else if (config.quantity >= 500) {
        unit *= 0.65
      } else if (config.quantity >= 200) {
        unit *= 0.8
      }
      return Math.round(unit * config.quantity)
    }
  }
}

/** Human-readable line title shown in the cart, admin and notifications. */
export function titleFor(config: CustomConfig): string {
  switch (config.kind) {
    case "custom":
      return `Своя наліпка ${config.size_cm}×${config.size_cm} см${
        config.laminated ? ", ламінована" : ""
      }`
    case "nick":
      return `Нік ${config.nick} (${config.platform}), ${
        NICK_SIZES[config.size].label
      }${config.background ? ", " + config.background : ""}${
        config.ink ? ", " + config.ink : ""
      }`
    case "logo": {
      const dims =
        config.shape === "square"
          ? `квадрат ${config.size_mm}×${config.size_mm} мм`
          : `коло ⌀${config.size_mm} мм`
      return `Тираж лого ${dims}, ${config.quantity} шт`
    }
  }
}

export function handleFor(kind: CustomKind): string {
  return CUSTOM_PRODUCTS.find((p) => p.kind === kind)!.handle
}
