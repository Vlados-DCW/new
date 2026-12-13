import { MedusaError } from "@medusajs/framework/utils"

/**
 * Sends order notifications to the shop's Telegram channel through a bot.
 *
 * Environment:
 *   TELEGRAM_BOT_TOKEN   token from @BotFather
 *   TELEGRAM_CHAT_ID     channel id (-100...) or @channel_username; the bot must be a channel admin
 */
export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID)
}

export function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

export async function sendTelegramMessage(html: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set"
    )
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html.slice(0, 4000),
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Telegram HTTP ${res.status}: ${body.slice(0, 200)}`
    )
  }
}
