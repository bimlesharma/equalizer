import { deflateSync } from "node:zlib"
import { writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const icons = join(dirname(fileURLToPath(import.meta.url)), "..", "icons")

function crc32(buf) {
  let c = ~0
  for (const byte of buf) {
    c ^= byte
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

function sdRoundBox(px, py, x, y, w, h, radius) {
  const qx = Math.abs(px - (x + w / 2)) - w / 2 + radius
  const qy = Math.abs(py - (y + h / 2)) - h / 2 + radius
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius
}

function png(size) {
  const scale = 4
  const big = size * scale
  const pixels = new Float32Array(big * big * 4)
  const over = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= big || y >= big || a <= 0) return
    const i = (y * big + x) * 4
    const dst = pixels[i + 3]
    const out = a + dst * (1 - a)
    if (out <= 0) return
    pixels[i] = (r * a + pixels[i] * dst * (1 - a)) / out
    pixels[i + 1] = (g * a + pixels[i + 1] * dst * (1 - a)) / out
    pixels[i + 2] = (b * a + pixels[i + 2] * dst * (1 - a)) / out
    pixels[i + 3] = out
  }
  const fill = (x, y, w, h, radius, color) => {
    const [r, g, b] = color
    const x0 = Math.max(0, Math.floor(x - 1))
    const y0 = Math.max(0, Math.floor(y - 1))
    const x1 = Math.min(big, Math.ceil(x + w + 1))
    const y1 = Math.min(big, Math.ceil(y + h + 1))
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const distance = sdRoundBox(px + 0.5, py + 0.5, x, y, w, h, radius)
        over(px, py, r, g, b, Math.max(0, Math.min(1, 0.8 - distance)))
      }
    }
  }
  const tile = 0.08 * big
  fill(tile, tile, big - tile * 2, big - tile * 2, 0.22 * big, [0.07, 0.07, 0.07])
  const bar = 0.145 * big
  const gap = 0.07 * big
  const group = bar * 3 + gap * 2
  const left = (big - group) / 2
  const mid = big / 2
  const bars = [
    [0.36, [0.95, 0.95, 0.95]],
    [0.56, [1, 0, 0.2]],
    [0.46, [0.95, 0.95, 0.95]],
  ]
  bars.forEach(([height, color], index) => {
    const h = height * big
    fill(left + index * (bar + gap), mid - h / 2, bar, h, bar / 2, color)
  })

  const raw = Buffer.alloc((size * 4 + 1) * size)
  const samples = scale * scale
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const i = ((y * scale + sy) * big + (x * scale + sx)) * 4
          const alpha = pixels[i + 3]
          r += pixels[i] * alpha
          g += pixels[i + 1] * alpha
          b += pixels[i + 2] * alpha
          a += alpha
        }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4
      const alpha = a / samples
      raw[o] = alpha ? Math.round((r / samples) / alpha * 255) : 0
      raw[o + 1] = alpha ? Math.round((g / samples) / alpha * 255) : 0
      raw[o + 2] = alpha ? Math.round((b / samples) / alpha * 255) : 0
      raw[o + 3] = Math.round(alpha * 255)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

for (const size of [16, 48, 128]) {
  await writeFile(join(icons, `${size}.png`), png(size))
}
