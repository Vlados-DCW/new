/**
 * Prints Nova Poshta refs for the sender city and warehouse, to fill in
 * NP_SENDER_CITY_REF and NP_SENDER_WAREHOUSE_REF in .env:
 *
 *   npx medusa exec ./src/scripts/np-sender.ts "Київ" "25"
 *
 * The first argument is the city name, the second the warehouse number or
 * part of its address.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { searchCities, searchWarehouses } from "../lib/nova-poshta"

export default async function npSender({ args }: ExecArgs) {
  const [city, warehouse = ""] = args
  if (!city) {
    console.log('Usage: npx medusa exec ./src/scripts/np-sender.ts "Місто" "номер відділення"')
    return
  }
  const cities = await searchCities(city)
  for (const c of cities.slice(0, 5)) {
    console.log(`\n${c.name} (${c.area} обл.)  NP_SENDER_CITY_REF=${c.ref}`)
    const list = await searchWarehouses(c.ref, warehouse)
    for (const w of list.slice(0, 10)) {
      console.log(`   ${w.name}\n     NP_SENDER_WAREHOUSE_REF=${w.ref}`)
    }
  }
}
