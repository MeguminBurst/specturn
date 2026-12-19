import { launch } from '../scripts/chrome.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('artifacts', { recursive: true })
const browser = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 930 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const url = new URL('../dist/SpecTurn.html', import.meta.url).href
  await page.goto(url)
  page.setDefaultTimeout(4000)
  await page.screenshot({ path: 'artifacts/demo.png' })

  assert.match(await page.innerText('#detail'), /枚举集合/)
  await page.click('#next')
  assert.match(await page.innerText('#detail'), /边界条件/)
  await page.click('[data-r=review]')
  assert.equal(await page.locator('#list button').count(), 2)
  await page.click('#swap')
  await page.fill('#query', '/lyrics')
  assert.match(await page.innerText('#detail'), /移除接口/)
  await page.setInputFiles('#file', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await page.waitForSelector('#error:not(:empty)')
  await page.setInputFiles('#file', 'examples/base.json')
  await page.waitForFunction(() => document.querySelector('#summary').innerText.includes(' 0 项'))
  const wait = page.waitForEvent('download')
  await page.click('#md')
  assert.equal((await wait).suggestedFilename(), 'spec-turn.md')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.screenshot({ path: 'artifacts/mobile.png' })
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    false,
    'mobile overflow',
  )
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await browser.close()
}
