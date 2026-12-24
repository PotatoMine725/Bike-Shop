import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { get } from 'node:http'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'
import { gunzipSync, zstdDecompressSync } from 'node:zlib'

const baseUrl = new URL(process.argv[2] ?? 'http://127.0.0.1:8081')
const indexHtml = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')
const assetPaths = [...indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"\s]+\.(?:js|css))"/g)].map(
  (match) => match[1],
)
assert.ok(
  assetPaths.some((path) => path.endsWith('.js')),
  'Expected a built JavaScript asset',
)
assert.ok(
  assetPaths.some((path) => path.endsWith('.css')),
  'Expected a built CSS asset',
)

function request(path, encoding) {
  return new Promise((resolve, reject) => {
    const req = get(new URL(path, baseUrl), { headers: { 'Accept-Encoding': encoding } }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      )
      res.on('error', reject)
    })
    req.setTimeout(2000, () => req.destroy(new Error('Proxy request timed out')))
    req.on('error', reject)
  })
}

for (let attempt = 0; attempt < 40; attempt += 1) {
  try {
    if ((await request('/', 'identity')).status === 200) break
  } catch {
    // The proxy or frontend may still be starting.
  }
  if (attempt === 39) throw new Error('Production proxy is unavailable')
  await delay(250)
}

for (const path of assetPaths) {
  const original = await request(path, 'identity')
  assert.equal(original.status, 200)
  assert.equal(original.headers['content-encoding'], undefined)
  assert.ok(original.body.length > 512, `${path} must exceed the compression threshold`)

  for (const [encoding, decompress] of [
    ['gzip', gunzipSync],
    ['zstd', zstdDecompressSync],
  ]) {
    const response = await request(path, encoding)
    assert.equal(response.status, 200)
    assert.equal(
      response.headers['content-encoding'],
      encoding,
      `${path} must be ${encoding} encoded`,
    )
    assert.deepEqual(decompress(response.body), original.body, `${path} must preserve content`)
  }
}

process.stdout.write('Production proxy compression smoke test passed.\n')
