// One check before publishing, run once: only what a visitor or a search engine would meet broken
// or missing. Style, weight and wording are advice in prompts/, not checks here. It never blocks
// publishing, and an agent skips it when the owner is in a hurry.
//   bun run verify                       build and check every file, with no browser
//   bun run verify -- https://domain     check the published site over HTTP and with isitagentready.com
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  NOT_INDEXED,
  RTL,
  indexNowKey,
  localeOf,
  locales,
  pageIn,
  routeOf,
  site,
} from './site-plugin.mjs'

const DIST = resolve(import.meta.dirname, '../dist')
// The address the check builds with: nothing listens on it.
const LOCAL = 'http://localhost:4173'
// Cloudflare's public check of what AI agents can use. It reads a public address only.
const AGENT_SCAN = 'https://isitagentready.com/api/scan'
// What this template gives every site. The scan's other checks need the owner's DNS, API or MCP.
const AGENT_CHECKS = [
  'robotsTxt',
  'sitemap',
  'linkHeaders',
  'markdownNegotiation',
  'robotsTxtAiRules',
  'contentSignals',
  'agentSkills',
  'webMcp',
  'ard',
]
const ICONS = [
  'favicon-32.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'og.png',
]

const notIndexed = (page) => page.endsWith(NOT_INDEXED)
const isFile = (path) => existsSync(path) && statSync(path).isFile()
// Takes an address as links write it: Arabic names are percent-encoded there, not on disk.
const siteFile = (address) => {
  const path = decodeURIComponent(address)
  return [path, `${path}.html`, join(path, 'index.html')].map((p) => join(DIST, p)).find(isFile)
}
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1]
const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) ?? []
const canonicalOf = (html) =>
  attr(tags(html, 'link').find((l) => attr(l, 'rel') === 'canonical') ?? '', 'href')

function checkPage(page, html, fail) {
  const say = (message) => fail(`${page}: ${message}`)
  const htmlTag = tags(html, 'html')[0] ?? ''
  const locale = localeOf(page)
  if (!notIndexed(page) && attr(htmlTag, 'lang') !== locale)
    say(`<html lang> must be "${locale}", it is "${attr(htmlTag, 'lang')}"`)
  if (!notIndexed(page) && attr(htmlTag, 'dir') !== (RTL.includes(locale) ? 'rtl' : 'ltr'))
    say(`<html dir> is wrong for ${locale}`)
  if (html.includes('{{locale:'))
    say('language link names a locale that is not in site.config.json')
  for (const [, island] of html.matchAll(/data-island="([^"]+)"/g))
    if (!isFile(resolve(`src/islands/${island}.js`)))
      say(`no island file: src/islands/${island}.js`)

  for (const a of tags(html, 'a')) {
    const href = attr(a, 'href')
    if (href === undefined || href === '#' || href === '') say(`dead link: ${a}`)
    else if (href.startsWith('#') && !html.includes(`id="${href.slice(1)}"`))
      say(`link to a missing section: ${href}`)
    else if (href.startsWith('/') && !href.startsWith('//') && !siteFile(href.split(/[?#]/)[0]))
      say(`broken link: ${href}`)
  }
  for (const img of tags(html, 'img')) {
    const src = attr(img, 'src') ?? ''
    if (src.startsWith('/') && !isFile(join(DIST, src))) say(`missing image: ${src}`)
    if (attr(img, 'alt') === undefined) say(`image without alt: ${src}`)
  }

  // Without a name, a screen reader cannot say what a button or a field is for.
  for (const [button, inner] of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)) {
    if (!attr(button, 'aria-label') && !inner.replace(/<[^>]+>/g, '').trim())
      say(`button without a name: ${button.slice(0, 80)}`)
  }
  const fields = [
    ...tags(html, 'input').filter((t) => !/type="(hidden|submit|button)"/.test(t)),
    ...tags(html, 'select'),
    ...tags(html, 'textarea'),
  ]
  const wrappers = (html.match(/<label\b[\s\S]*?<\/label>/gi) ?? []).filter((label) =>
    label.replace(/<[^>]+>/g, '').trim(),
  )
  for (const field of fields)
    if (
      !attr(field, 'aria-label') &&
      !html.includes(`for="${attr(field, 'id')}"`) &&
      !wrappers.some((label) => label.includes(field))
    )
      say(`field without a label: ${field.slice(0, 80)}`)

  if (notIndexed(page)) return
  if (!/<title>[^<]+<\/title>/.test(html)) say('no <title>')
  if (canonicalOf(html) !== LOCAL + routeOf(page)) say(`canonical is ${canonicalOf(html)}`)
}

function checkFiles(pages, fail) {
  // Each language is generated from the same view, so the same words twice mean untranslated text.
  const words = (page) =>
    readFileSync(join(DIST, page), 'utf-8')
      .split('<main')[1]
      ?.split('</main>')[0]
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  for (const page of pages.filter((p) => !notIndexed(p) && localeOf(p) === locales[0])) {
    for (const language of locales.slice(1)) {
      if (words(page) === words(pageIn(page, language)))
        fail(
          `${pageIn(page, language)} has the same text as ${page}: write every word as {{t:key}} in src/views/ with its text in src/locales/`,
        )
    }
  }
  const absent = [
    'favicon.ico',
    ...ICONS,
    'robots.txt',
    'sitemap.xml',
    'llms.txt',
    'llms-full.txt',
    'index.html.md',
    '.well-known/ai-catalog.json',
    '.well-known/agent-skills/index.json',
    'site.webmanifest',
    'sw.js',
    `${indexNowKey}.txt`,
    NOT_INDEXED,
  ].filter((file) => !isFile(join(DIST, file)))
  if (absent.length) return fail(`missing from the site: ${absent.join(', ')}`)
  const routes = pages
    .filter((p) => !notIndexed(p))
    .map((p) => `${LOCAL}${routeOf(p)}`)
    .sort()
  const locs = [
    ...readFileSync(join(DIST, 'sitemap.xml'), 'utf-8').matchAll(/<loc>([^<]+)<\/loc>/g),
  ]
    .map((m) => m[1])
    .sort()
  if (routes.join() !== locs.join())
    fail(`sitemap.xml does not list exactly the public pages: ${locs.join(', ')}`)

  const llms = readFileSync(join(DIST, 'llms.txt'), 'utf-8')
  const own = [...llms.matchAll(/\]\((https?:\/\/[^)]+)\)/g)]
    .map((m) => new URL(m[1]))
    .filter((u) => u.origin === LOCAL)
  for (const u of own)
    if (!siteFile(u.pathname)) fail(`llms.txt links to a missing page: ${u.pathname}`)
}

function placeholders(pages) {
  const found = []
  if (new URL(site.url).hostname === 'example.com')
    found.push('site.config.json: "url" is still example.com')
  if (/example\.com/.test(site.email)) found.push('site.config.json: "email" is still example.com')
  for (const [locale, { name }] of Object.entries(site.locales))
    if (name === 'Landlight') found.push(`site.config.json: the ${locale} name is still Landlight`)
  for (const file of [...pages, 'llms.txt']) {
    const text = readFileSync(join(DIST, file), 'utf-8')
    if (/data-placeholder|example\.com/.test(text))
      found.push(`${file}: template content not replaced (data-placeholder or example.com)`)
  }
  return found
}

async function checkHttp(base, fail) {
  for (const path of [
    '/robots.txt',
    '/sitemap.xml',
    '/llms.txt',
    '/llms-full.txt',
    '/favicon.ico',
    '/og.png',
    '/site.webmanifest',
    '/sw.js',
    `/${indexNowKey}.txt`,
  ]) {
    const response = await fetch(base + path, { redirect: 'manual' })
    if (response.status !== 200) fail(`${path} answers ${response.status}`)
  }
  if (!/no-cache|max-age=0/.test((await fetch(`${base}/sw.js`)).headers.get('cache-control') ?? ''))
    fail('sw.js must be revalidated on every request, or updates will not reach visitors')
  // Without it, a cache could give a visitor the Markdown copy instead of the page.
  const copy = await fetch(`${base}/`, { headers: { accept: 'text/markdown' } })
  if (!/\baccept\b(?!-)/i.test(copy.headers.get('vary') ?? ''))
    fail('the Markdown home page does not send Vary: Accept')
  const missing = await fetch(`${base}/this-page-does-not-exist`)
  if (missing.status !== 404) fail(`a missing page answers ${missing.status}, it must be 404`)
  else if (!/<h1/i.test(await missing.text())) fail('a missing page does not show the 404 page')
  const sitemap = await (await fetch(`${base}/sitemap.xml`)).text()
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  if (!urls.length) fail('sitemap.xml lists no pages')
  for (const url of urls) {
    if (!url.startsWith(base)) {
      fail(`sitemap.xml lists another site: ${url}`)
      continue
    }
    const html = await (await fetch(url)).text()
    if (canonicalOf(html) !== url) fail(`${url}: canonical is ${canonicalOf(html)}`)
  }
}

// Advice only: a service that is down or slow never fails the check.
async function scanForAgents(url) {
  try {
    const response = await fetch(AGENT_SCAN, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!response.ok) throw new Error(`it answers ${response.status}`)
    const { level, levelName, checks } = await response.json()
    const results = Object.assign({}, ...Object.values(checks))
    console.log(
      `agents: level ${level} (${levelName})  https://isitagentready.com/${new URL(url).host}`,
    )
    for (const id of AGENT_CHECKS)
      if (results[id]?.status !== 'pass')
        console.log(
          `advice: agents: ${id}: ${results[id]?.message ?? 'no result'}: see prompts/03-seo-and-agents.md`,
        )
  } catch (error) {
    console.log(`advice: agents: isitagentready.com was skipped: ${error.message}`)
  }
}

function finish(problems) {
  if (!problems.length) {
    console.log('\nVERIFY PASSED: every check is green.')
    process.exit(0)
  }
  console.log(
    `\nVERIFY FAILED: ${problems.length} problem(s). Fix them with prompts/04-verify.md before publishing; name any left in your report.`,
  )
  for (const problem of problems) console.log(`  - ${problem}`)
  process.exit(1)
}

const problems = []
const fail = (message) => problems.push(message)
const live = process.argv[2]?.replace(/\/$/, '')

if (live) {
  try {
    await checkHttp(live, fail)
    await scanForAgents(live)
  } catch (error) {
    fail(`could not run the checks: ${error.message}`)
  }
} else {
  try {
    execFileSync('bun', ['run', 'build'], {
      stdio: 'inherit',
      env: { ...process.env, SITE_URL: LOCAL },
    })
  } catch {
    finish(['the build failed: fix the errors printed above'])
  }
  const pages = readdirSync(DIST, { recursive: true })
    .filter((f) => f.endsWith('.html'))
    .sort()
  for (const page of pages) checkPage(page, readFileSync(join(DIST, page), 'utf-8'), fail)
  checkFiles(pages, fail)
  // A missing file is already reported, and its text cannot be read.
  if (isFile(join(DIST, 'llms.txt'))) problems.push(...placeholders(pages))
}
finish(problems)
