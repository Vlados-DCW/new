/**
 * Local Nova Poshta directory: every city with branches or parcel lockers
 * where a parcel can be received. Built from the public AddressGeneral
 * getWarehouses method (no API key needed), stored gzipped in
 * data/np-directory.json.gz and refreshed by the np-refresh job.
 *
 * Checkout search runs against this copy, so it is fast and works before
 * the shop's API key is configured.
 */
import { MedusaError } from "@medusajs/framework/utils"
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { gunzipSync, gzipSync } from "node:zlib"

export type WarehouseKind = "branch" | "postomat"

/** [ref, name, area, settlement type, receiving points count] */
type CityRow = [string, string, string, string, number]
/** [ref, city index, number, "b" | "p", description] */
type WarehouseRow = [string, number, string, "b" | "p", string]

export type NpDirectory = {
  updated_at: string
  cities: CityRow[]
  warehouses: WarehouseRow[]
}

export const DIRECTORY_PATH = join(process.cwd(), "data", "np-directory.json.gz")

const API_URL = "https://api.novaposhta.ua/v2.0/json/"

type RawWarehouse = {
  Ref: string
  Number: string
  Description: string
  CityRef: string
  CityDescription: string
  SettlementAreaDescription: string
  SettlementTypeDescription: string
  CategoryOfWarehouse: string
  WarehouseStatus: string
  DenyToSelect: string
}

/** Downloads all warehouses page by page from the public NP API. */
export async function downloadWarehouses(
  log: (msg: string) => void = () => {}
): Promise<RawWarehouse[]> {
  const all: RawWarehouse[] = []
  for (let page = 1; page < 200; page++) {
    let json: any = null
    for (let attempt = 0; attempt < 4 && !json?.success; attempt++) {
      try {
        const res = await fetch(API_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            apiKey: process.env.NOVAPOSHTA_API_KEY || "",
            modelName: "AddressGeneral",
            calledMethod: "getWarehouses",
            methodProperties: { Page: String(page), Limit: "2000" },
          }),
        })
        json = await res.json()
      } catch {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)))
      }
    }
    if (!json?.success) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Nova Poshta getWarehouses failed on page ${page}`
      )
    }
    all.push(...json.data)
    log(`page ${page}: ${all.length}/${json.info?.totalCount}`)
    if (!json.data.length || all.length >= Number(json.info?.totalCount || 0)) {
      break
    }
  }
  return all
}

/** Keeps the points where a customer can receive a parcel, in compact form. */
export function buildDirectory(raw: RawWarehouse[]): NpDirectory {
  const receiving = raw.filter(
    (w) =>
      w.WarehouseStatus === "Working" &&
      w.DenyToSelect !== "1" &&
      ["Branch", "Store", "Postomat"].includes(w.CategoryOfWarehouse)
  )
  const cityIndex = new Map<string, number>()
  const cities: CityRow[] = []
  const warehouses: WarehouseRow[] = []
  for (const w of receiving) {
    let idx = cityIndex.get(w.CityRef)
    if (idx === undefined) {
      idx = cities.length
      cityIndex.set(w.CityRef, idx)
      cities.push([
        w.CityRef,
        w.CityDescription,
        w.SettlementAreaDescription,
        w.SettlementTypeDescription,
        0,
      ])
    }
    cities[idx][4]++
    const postomat = w.CategoryOfWarehouse === "Postomat"
    warehouses.push([
      w.Ref,
      idx,
      w.Number,
      postomat ? "p" : "b",
      w.Description.replace(/^Поштомат "Нова Пошта" /, "Поштомат ").trim(),
    ])
  }
  warehouses.sort((a, b) => a[1] - b[1] || Number(a[2]) - Number(b[2]))
  return { updated_at: new Date().toISOString(), cities, warehouses }
}

export function saveDirectory(dir: NpDirectory, path = DIRECTORY_PATH) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, gzipSync(JSON.stringify(dir)))
  cache = null
}

type Indexed = NpDirectory & {
  cityNorm: string[]
  byCity: Map<number, WarehouseRow[]>
}

let cache: Indexed | null = null

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’ʼ`']/g, "'")
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim()
}

function load(): Indexed | null {
  if (cache) {
    return cache
  }
  if (!existsSync(DIRECTORY_PATH)) {
    return null
  }
  const dir = JSON.parse(gunzipSync(readFileSync(DIRECTORY_PATH)).toString("utf8")) as NpDirectory
  const byCity = new Map<number, WarehouseRow[]>()
  for (const w of dir.warehouses) {
    const list = byCity.get(w[1]) || []
    list.push(w)
    byCity.set(w[1], list)
  }
  cache = { ...dir, cityNorm: dir.cities.map((c) => norm(c[1])), byCity }
  return cache
}

export function isDirectoryAvailable(): boolean {
  return load() !== null
}

export type DirCity = {
  ref: string
  name: string
  area: string
  type: string
  branches: number
}

export function searchCities(query: string, limit = 20): DirCity[] {
  const dir = load()
  const q = norm(query)
  if (!dir || q.length < 2) {
    return []
  }
  const hits: { i: number; score: number }[] = []
  dir.cityNorm.forEach((name, i) => {
    let score = -1
    if (name === q) {
      score = 3
    } else if (name.startsWith(q)) {
      score = 2
    } else if (name.includes(q)) {
      score = 1
    }
    if (score >= 0) {
      hits.push({ i, score })
    }
  })
  hits.sort(
    (a, b) => b.score - a.score || dir.cities[b.i][4] - dir.cities[a.i][4]
  )
  return hits.slice(0, limit).map(({ i }) => {
    const c = dir.cities[i]
    return { ref: c[0], name: c[1], area: c[2], type: c[3], branches: c[4] }
  })
}

export type DirWarehouse = {
  ref: string
  number: string
  kind: WarehouseKind
  name: string
}

export function searchWarehouses(
  cityRef: string,
  query: string,
  kind?: WarehouseKind,
  limit = 50
): DirWarehouse[] {
  const dir = load()
  if (!dir) {
    return []
  }
  const idx = dir.cities.findIndex((c) => c[0] === cityRef)
  if (idx < 0) {
    return []
  }
  const k = kind === "postomat" ? "p" : kind === "branch" ? "b" : null
  let list = (dir.byCity.get(idx) || []).filter((w) => !k || w[3] === k)
  const q = norm(query.replace(/^№/, ""))
  if (q) {
    if (/^\d+$/.test(q)) {
      list = list
        .filter((w) => w[2].startsWith(q))
        .sort((a, b) => Number(a[2] !== q) - Number(b[2] !== q) || a[2].length - b[2].length)
    } else {
      list = list.filter((w) => norm(w[4]).includes(q))
    }
  }
  return list.slice(0, limit).map((w) => ({
    ref: w[0],
    number: w[2],
    kind: w[3] === "p" ? "postomat" : "branch",
    name: w[4],
  }))
}

export function findWarehouse(ref: string): DirWarehouse & { cityRef: string } | null {
  const dir = load()
  const w = dir?.warehouses.find((x) => x[0] === ref)
  if (!dir || !w) {
    return null
  }
  return {
    ref: w[0],
    number: w[2],
    kind: w[3] === "p" ? "postomat" : "branch",
    name: w[4],
    cityRef: dir.cities[w[1]][0],
  }
}
