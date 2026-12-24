// Every page is static HTML. Add here only what a single island needs; keep the
// first screen free of JavaScript. `html.js` lets CSS branch on JavaScript.
document.documentElement.classList.add('js')

// WebMCP: only browsers that support it download the tools.
if (document.modelContext ?? navigator.modelContext) import('./webmcp.js')
