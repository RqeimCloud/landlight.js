import { defineConfig } from 'vite-plus'
import tailwindcss from '@tailwindcss/vite'
import htmlInclude from 'vite-plugin-html-include'
import { inlineStyles, renderPages, seo, writeAgentFiles } from './scripts/site-plugin.mjs'
import { readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, relative, dirname } from 'node:path'

const walk = (dir, base = dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = resolve(dir, d.name)
    return d.isDirectory() ? walk(p, base) : [relative(base, p)]
  })

renderPages()
const pages = walk(resolve('src/pages')).filter((f) => f.endsWith('.html'))
const input = Object.fromEntries(
  pages.map((f) => [f.replace(/\.html$/, ''), resolve('src/pages', f)]),
)

const rewriter = () => ({
  name: 'rewriter',
  enforce: 'pre',
  configureServer(s) {
    s.middlewares.use((r, _, n) => {
      const u = r.url
      if (!u) return n()
      const [path, qs] = u.split('?')
      const q = qs ? '?' + qs : ''
      const clean = path.replace(/\/+$/, '') || '/'
      if (path === '/' || path === '/index.html') r.url = '/pages/index.html' + q
      else if (path.endsWith('.html') && !path.startsWith('/pages/')) r.url = '/pages' + path + q
      else if (!path.includes('.') && !path.startsWith('/pages/') && !path.startsWith('/@')) {
        // /en/ and /en are a language's home: the file is pages/en/index.html, not pages/en.html.
        const flat = resolve('src/pages', '.' + clean + '.html')
        r.url =
          (existsSync(flat) ? '/pages' + clean + '.html' : '/pages' + clean + '/index.html') + q
      }
      n()
    })
  },
})

// While developing, a change to a view or a text file regenerates the pages.
const views = () => ({
  name: 'views',
  configureServer(server) {
    server.watcher.on('all', (_, file) => {
      if (!file.startsWith(resolve('src/views')) && !file.startsWith(resolve('src/locales'))) return
      try {
        renderPages()
        server.ws.send({ type: 'full-reload' })
      } catch (error) {
        console.error(error.message)
      }
    })
  },
})

const flattener = () => ({
  name: 'flattener',
  apply: 'build',
  closeBundle() {
    const src = resolve('dist/pages')
    if (!existsSync(src)) return
    walk(src).forEach((f) => {
      const abs = resolve(src, f)
      const dest = resolve('dist', f)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, readFileSync(abs, 'utf-8'))
      rmSync(abs)
    })
    rmSync(src, { recursive: true })
    inlineStyles()
    writeAgentFiles()
  },
})

export default defineConfig({
  base: '/',
  root: 'src',
  appType: 'mpa',
  plugins: [
    tailwindcss(),
    htmlInclude({ root: process.cwd() }),
    views(),
    rewriter(),
    flattener(),
    seo(pages),
  ],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: { input },
  },
  lint: { ignorePatterns: ['dist/**', 'media/**', 'node_modules/**'] },
  fmt: {
    printWidth: 100,
    semi: false,
    singleQuote: true,
    ignorePatterns: ['dist/**', 'media/**', 'bun.lock', '**/*.md', '**/*.html'],
  },
})
