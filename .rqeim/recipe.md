# Recipe: a change to a site made from this template

Rqeim gives this file to the agent working in a site made from this template. `AGENTS.md` and
`.agent/` hold the full rules; this is the path a change takes. The site is static HTML: no
server, database, controller or browser router. The contact page is the worked example.

If the project has its own `.rqeim/recipe.md` and it differs from this text, follow that one: the
project started from a ready application with its own shape.

## Find the place first

1. Search the user's own words in `src/locales/<language>.json`: that gives the key.
2. Search the key (`{{t:contact.heading}}`) in `src/views/` and `src/components/`: that is the
   place. A key used in several places, or a part in `src/components/`, changes every page.
3. Words that no locale file has are written directly in the view: search `src/views/`.

## A small change: only its own file

- **Words:** the key's value in every `src/locales/*.json`. The view does not change.
- **One element's size, colour or spacing:** its classes in the view or component.
- **The look of the whole site:** the tokens (`@theme` or `:root`) and the shared classes, both in
  `src/app.css`. Never the same fix repeated page by page.
- **What AI agents are told about the site:** `src/skills/website-guide/SKILL.md`; the rules are in
  `prompts/03-seo-and-agents.md`. Whether AI may search, quote or train on it: `contentSignal` in
  `site.config.json`, the owner's decision.
- **Name, address, email, phone or social links:** `site.config.json`, then search the old value in
  `src/`: locale texts and views may repeat it.

## A new page or section, in order

1. **View:** `src/views/<page>.html`, shaped like `src/views/contact.html`: `<html lang="{{lang}}"
   dir="{{dir}}">`, title and description, the header include, `<main id="main">` with one `h1`,
   the footer include, `/app.js`. A section goes inside the page's `<main>`.
2. **Words:** every visible word is a `{{t:page.key}}`, with the same key in every locale file,
   written as its own speakers would say it.
3. **Links:** `{{href:<page>}}`, and the page's link in `src/components/header.html` or
   `footer.html` with its `nav` key.
4. **Images:** the original in `media/`, then `bun run assets`; use the tag it prints.
5. **Interaction:** HTML and CSS first, then Alpine (`x-data`), then `src/islands/<name>.js`.
6. **See it:** open the page in every language, at phone width too. For a new page run
   `bun run build`: it names a missing key or include.

The build writes canonical, hreflang, Open Graph, JSON-LD, the sitemap and `robots.txt`.

## Mistakes to avoid

- Editing `src/pages/` or `dist/`: both are generated and replaced.
- A copy of a page per language, or a key added to one language only (the build stops).
- `left`/`right` classes: use `ms-`, `me-`, `ps-`, `pe-`, `text-start`, so Arabic and English both
  work.
- Changing `scripts/`, `vite.config.js`, `nginx.conf` or `src/app.js` for a page's need.
- A CDN script or font, a browser framework, or an invented phone, price or testimonial.
- Running `npm` or `node` here: the tools run on Bun (`sh scripts/setup-copy.sh` once per copy).
