import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  buildDirectory,
  downloadWarehouses,
  saveDirectory,
} from "../lib/np-directory"

/** Refreshes the Nova Poshta branch and parcel locker directory every night. */
export default async function npRefreshJob(container: MedusaContainer) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const dir = buildDirectory(await downloadWarehouses())
    saveDirectory(dir)
    logger.info(`Nova Poshta directory refreshed: ${dir.warehouses.length} points`)
  } catch (e) {
    logger.error(`Nova Poshta directory refresh failed: ${(e as Error).message}`)
  }
}

export const config = {
  name: "np-directory-refresh",
  schedule: "17 3 * * *",
}
