// What AI agents read, written once the pages exist so it cannot disagree with them: llms.txt, a
// Markdown copy beside every page (nginx.conf serves it for `Accept: text/markdown`), and the
// skills in src/skills/ with their two discovery files. The same file in every website template.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  NOT_INDEXED,
  defaultLocale,
  localeOf,
  locales,
  origin,
  plain,
  routeOf,
  site,
} from './site-plugin.mjs'

const DIST = resolve('dist')
const SKILLS = resolve('src/skills')
const SKILLS_PATH = '/.well-known/agent-skills'

const write = (path, content) => {
  const file = join(DIST, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

const oneLine = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

// The page's <main> as Markdown: headings, paragraphs, lists, links and image descriptions.
const markdown = (html, url) =>
  plain(
    html
      .slice(html.indexOf('<main'), html.indexOf('</main>'))
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/<(\w+)\b[^>]*\saria-hidden="true"[^>]*>[^<]*<\/\1>/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/<img\b[^>]*\salt="([^"]+)"[^>]*>/gi, ' $1 ')
      .replace(/<a\b[^>]*\shref="([^"#][^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) =>
        oneLine(inner) ? `[${oneLine(inner)}](${new URL(href, url)})` : '',
      )
      .replace(
        /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
        (_, level, inner) => `\n\n${'#'.repeat(Number(level))} ${oneLine(inner)}\n\n`,
      )
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<br\b[^>]*>/gi, '\n')
      .replace(
        /<\/?(p|div|section|article|header|footer|figure|figcaption|blockquote|ul|ol|dl|dt|dd|table|tr|address|form|details|summary)\b[^>]*>/gi,
        '\n\n',
      )
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    // A list item whose words sit in a block of their own still starts on its dash.
    .replace(/^-\n+(?=[^\s-])/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const readPage = (page) => {
  const html = readFileSync(join(DIST, page), 'utf-8')
  const url = origin + routeOf(page)
  const title = plain(html.match(/<title>([^<]*)/)[1])
  const description = plain(html.match(/name="description"\s+content="([^"]*)/)[1])
  const head = Object.entries({ title, description, url, lang: localeOf(page) })
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join('\n')
  return { page, url, title, description, text: `---\n${head}\n---\n\n${markdown(html, url)}\n` }
}

// Every src/skills/<name>/SKILL.md, with the site's own name and address in it.
const readSkills = () =>
  readdirSync(SKILLS).map((name) => {
    const text = readFileSync(join(SKILLS, name, 'SKILL.md'), 'utf-8')
      .replaceAll('{{name}}', site.locales[defaultLocale].name)
      .replaceAll('{{url}}', origin)
    const description = text.match(/^description: (.+)$/m)?.[1]
    if (text.match(/^name: (.+)$/m)?.[1] !== name || !description)
      throw new Error(
        `src/skills/${name}/SKILL.md must start with "name: ${name}" and a one-line "description:"`,
      )
    return { name, description, text, path: `${SKILLS_PATH}/${name}/SKILL.md` }
  })

const writeSkills = (skills) => {
  for (const { path, text } of skills) write(path, text)
  // https://github.com/cloudflare/agent-skills-discovery-rfc
  const index = {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: skills.map(({ name, description, path, text }) => ({
      name,
      type: 'skill-md',
      description,
      url: path,
      digest: `sha256:${createHash('sha256').update(text).digest('hex')}`,
    })),
  }
  write(`${SKILLS_PATH}/index.json`, JSON.stringify(index, null, 2))
  // https://agenticresourcediscovery.org
  const host = new URL(origin).hostname
  const catalog = {
    specVersion: '0.9',
    host: { displayName: site.locales[defaultLocale].name },
    entries: skills.map(({ name, description, path }) => ({
      identifier: `urn:air:${host}:${name}:skill`,
      displayName: name,
      description,
      type: 'application/agent-skills+md',
      url: origin + path,
    })),
  }
  write('/.well-known/ai-catalog.json', JSON.stringify(catalog, null, 2))
}

export const writeAgentFiles = () => {
  const pages = readdirSync(DIST, { recursive: true })
    .filter((f) => f.endsWith('.html') && !f.endsWith(NOT_INDEXED))
    .sort()
    .map(readPage)
  for (const { page, text } of pages) write(`${page}.md`, text)
  const skills = readSkills()
  writeSkills(skills)

  const { name, description } = site.locales[defaultLocale]
  const contact = [site.email, site.phone].filter(Boolean).join(', ')
  const summary = `# ${name}\n\n> ${description}${contact ? ` Contact: ${contact}.` : ''}\n\n`
  const lists = locales.map((locale) => {
    const own = pages.filter(({ page }) => localeOf(page) === locale)
    return `## Pages (${locale})\n${own.map((p) => `- [${p.title}](${p.url}): ${p.description}`).join('\n')}`
  })
  const more = [
    `- [All page text](${origin}/llms-full.txt): every page as Markdown. One page: request its address with \`Accept: text/markdown\`.`,
    ...skills.map(
      (skill) => `- [Skill: ${skill.name}](${origin}${skill.path}): ${skill.description}`,
    ),
  ]
  write('llms.txt', `${summary}${lists.join('\n\n')}\n\n## More\n${more.join('\n')}\n`)
  write('llms-full.txt', `${summary}${pages.map(({ text }) => text).join('\n')}`)
}
