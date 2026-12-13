import { AbstractNotificationProviderService } from "@medusajs/framework/utils"
import type {
  Logger,
  ProviderSendNotificationDTO,
  ProviderSendNotificationResultsDTO,
} from "@medusajs/framework/types"
import nodemailer, { type Transporter } from "nodemailer"
import { renderTemplate } from "./templates"

type Options = {
  host?: string
  port?: number
  secure?: boolean
  user?: string
  pass?: string
  from?: string
}

/**
 * Email provider for customer notifications. Sends through SMTP when
 * SMTP_HOST is configured; otherwise logs the rendered email so development
 * and testing work without a mail server.
 */
class SmtpNotificationService extends AbstractNotificationProviderService {
  static identifier = "stickerlab-email"

  protected logger_: Logger
  protected options_: Options
  protected transporter_: Transporter | null

  constructor({ logger }: { logger: Logger }, options: Options) {
    super()
    this.logger_ = logger
    this.options_ = options
    this.transporter_ = options.host
      ? nodemailer.createTransport({
          host: options.host,
          port: options.port || 465,
          secure: options.secure ?? (options.port || 465) === 465,
          auth: options.user ? { user: options.user, pass: options.pass } : undefined,
        })
      : null
  }

  async send(
    notification: ProviderSendNotificationDTO
  ): Promise<ProviderSendNotificationResultsDTO> {
    const { subject, text, html } = renderTemplate(
      notification.template,
      (notification.data || {}) as any
    )
    if (!this.transporter_) {
      this.logger_.info(
        `[email not configured] to=${notification.to} subject="${subject}"\n${text}`
      )
      return {}
    }
    const info = await this.transporter_.sendMail({
      from: this.options_.from || this.options_.user,
      to: notification.to,
      subject,
      text,
      html,
    })
    return { id: info.messageId }
  }
}

export default SmtpNotificationService
