import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { URL } from 'node:url'

const baseUrl = new URL(process.argv[2] ?? 'http://127.0.0.1:8080')
const indexHtml = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8')

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await globalThis.fetch(baseUrl, {
        signal: globalThis.AbortSignal.timeout(1000),
      })
      if (response.ok) return
    } catch {
      // The container may still be starting.
    }
    await delay(250)
  }
  throw new Error(`Frontend server is unavailable at ${baseUrl}`)
}

await waitForServer()

for (const route of ['/admin', '/admin/products', '/admin/unknown', '/products/demo-bike']) {
  const response = await globalThis.fetch(new URL(route, baseUrl))
  assert.equal(response.status, 200, `${route} must serve the SPA entry point`)
  assert.equal(await response.text(), indexHtml, `${route} must return index.html`)
  assert.match(
    response.headers.get('cache-control') ?? '',
    /no-cache/,
    `${route} must revalidate HTML`,
  )
}

const assetPath = indexHtml.match(/src="(\/assets\/[^\s"]+\.js)"/)?.[1]
assert.ok(assetPath, 'The built index must reference a JavaScript asset')
const asset = await globalThis.fetch(new URL(assetPath, baseUrl))
assert.equal(asset.status, 200, 'The referenced JavaScript asset must be served')
assert.match(asset.headers.get('content-type') ?? '', /javascript/)

const missingAsset = await globalThis.fetch(new URL('/assets/__missing_spa_test__.js', baseUrl))
assert.equal(missingAsset.status, 404, 'A missing JavaScript chunk must return 404')

process.stdout.write('Production SPA route smoke test passed.\n')
