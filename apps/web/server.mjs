// Tiny static server for local development: node server.mjs [port]
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL(".", import.meta.url))
const port = Number(process.argv[2] || process.env.PORT || 8000)
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
}

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname)
  const file = normalize(join(root, path === "/" ? "index.html" : path))
  if (!file.startsWith(root) || file.endsWith(".mjs") || file.includes("node_modules")) {
    res.writeHead(404).end()
    return
  }
  try {
    const body = await readFile(file)
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" })
    res.end(body)
  } catch {
    res.writeHead(404).end("Not found")
  }
}).listen(port, () => console.log(`StickerLab storefront on http://localhost:${port}`))
