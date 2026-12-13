/**
 * Downloads the Nova Poshta directory (cities, branches, parcel lockers) and
 * writes data/np-directory.json.gz for checkout search:
 *
 *   npx medusa exec ./src/scripts/np-import.ts
 *   npx medusa exec ./src/scripts/np-import.ts /path/to/raw-warehouses.json
 *
 * With a path, it builds the directory from a saved getWarehouses dump instead.
 */
import { readFileSync } from "node:fs"
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  DIRECTORY_PATH,
  buildDirectory,
  downloadWarehouses,
  saveDirectory,
} from "../lib/np-directory"

export default async function npImport({ container, args }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const raw = args[0]
    ? JSON.parse(readFileSync(args[0], "utf8"))
    : await downloadWarehouses((m) => logger.info(m))
  const dir = buildDirectory(raw)
  saveDirectory(dir)
  const postomats = dir.warehouses.filter((w) => w[3] === "p").length
  logger.info(
    `Nova Poshta directory saved to ${DIRECTORY_PATH}: ${dir.cities.length} cities, ` +
      `${dir.warehouses.length - postomats} branches, ${postomats} parcel lockers`
  )
}
