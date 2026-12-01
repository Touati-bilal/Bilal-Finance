import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const src = path.resolve('public/assets/bilal-finance-logo.png')
const out = path.resolve('public')

await mkdir(path.join(out, 'icons'), { recursive: true })
await mkdir(path.join(out, 'assets'), { recursive: true })

const input = sharp(src)

// 1. logo.png — full-resolution optimized copy (1024px, high quality)
await input.clone().resize(1024, 1024, { fit: 'contain', background: '#000000' }).png({ compressionLevel: 9 }).toFile(path.join(out, 'assets/logo.png'))

// 2. Standard PWA icons — full logo, black background
for (const size of [192, 512]) {
  await input.clone()
    .resize(size, size, { fit: 'contain', background: '#000000' })
    .png({ compressionLevel: 9 })
    .toFile(path.join(out, `icons/icon-${size}.png`))
}

// 3. Maskable icon — logo scaled into central safe zone (80%) on black
await sharp({
  create: { width: 512, height: 512, channels: 4, background: '#000000' }
})
  .composite([{
    input: await input.clone().resize(410, 410, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(),
    left: 51,
    top: 51
  }])
  .png({ compressionLevel: 9 })
  .toFile(path.join(out, 'icons/icon-maskable-512.png'))

// 4. Favicon ICO — 64x64 (ICO container supports multiple sizes; 64 is sufficient)
await input.clone().resize(64, 64, { fit: 'contain', background: '#000000' })
  .png()
  .toFile(path.join(out, 'favicon-64.png'))

// Convert PNG to ICO format manually (ICO header + PNG data)
import { readFile, writeFile, unlink } from 'node:fs/promises'
const pngBuf = await readFile(path.join(out, 'favicon-64.png'))
const icoHeader = Buffer.alloc(6)
icoHeader.writeUInt16LE(0, 0) // reserved
icoHeader.writeUInt16LE(1, 2) // type: icon
icoHeader.writeUInt16LE(1, 4) // count: 1
const icoEntry = Buffer.alloc(16)
icoEntry.writeUInt8(64, 0)  // width
icoEntry.writeUInt8(64, 1)  // height
icoEntry.writeUInt8(0, 2)   // colors
icoEntry.writeUInt8(0, 3)   // reserved
icoEntry.writeUInt16LE(1, 4)  // planes
icoEntry.writeUInt16LE(32, 6) // bits per pixel
icoEntry.writeUInt32LE(pngBuf.length, 8)  // data size
icoEntry.writeUInt32LE(22, 12) // offset to data
await writeFile(path.join(out, 'favicon.ico'), Buffer.concat([icoHeader, icoEntry, pngBuf]))
await unlink(path.join(out, 'favicon-64.png'))

// 5. Legacy icon paths (used by current app) — update to new logo
for (const size of [192, 512]) {
  await input.clone().resize(size, size, { fit: 'contain', background: '#000000' })
    .png({ compressionLevel: 9 })
    .toFile(path.join(out, `icon-${size}.png`))
}
await input.clone().resize(512, 512, { fit: 'contain', background: '#000000' })
  .png({ compressionLevel: 9 })
  .toFile(path.join(out, 'apple-touch-icon.png'))

console.log('Done: generated logo.png, favicon.ico, icons/icon-192.png, icon-512.png, icon-maskable-512.png')
