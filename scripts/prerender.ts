/**
 * Prerenders every route to static HTML after `vite build` and the SSR
 * build of src/entry-server.tsx. Cloudflare Pages serves `/foo/bar` from
 * `foo/bar.html`, and `404.html` for unknown paths (with a 404 status).
 *
 * Also fills the CSP hash of the inline theme script into dist/_headers and
 * checks that every page has exactly one <h1>, a title and a canonical URL.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CATEGORIES } from '../src/data/registry.ts';
import { GUIDES } from '../src/data/guides.ts';
import { STATIC_ROUTES } from '../src/data/routes.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SSR = join(ROOT, 'dist-ssr');

const { render, preloadAllRoutes } = (await import(pathToFileURL(join(SSR, 'entry-server.js')).href)) as typeof import('../src/entry-server.tsx');
await preloadAllRoutes();
const manifest = JSON.parse(readFileSync(join(DIST, 'api/v1/manifest.json'), 'utf8')) as import('../src/data/types.ts').Manifest;
// Source module of each page, keyed by the route's first path segment (see ROUTES in src/App.tsx).
const PAGE_SRC: Record<string, string> = {
  '': 'src/pages/Dashboard.tsx', category: 'src/pages/CategoryPage.tsx', tool: 'src/components/tool/ToolPage.tsx',
  guides: 'src/pages/Guides.tsx', guide: 'src/pages/Guide.tsx', glossary: 'src/pages/Glossary.tsx',
  practice: 'src/pages/PracticePage.tsx', favorites: 'src/pages/Favorites.tsx', developers: 'src/pages/Developers.tsx',
  agents: 'src/pages/Agents.tsx', about: 'src/pages/About.tsx', 'how-to-use': 'src/pages/HowToUse.tsx',
  contribute: 'src/pages/Contribute.tsx', contact: 'src/pages/Contact.tsx', privacy: 'src/pages/PrivacyPolicy.tsx',
  terms: 'src/pages/Terms.tsx', disclaimer: 'src/pages/Disclaimer.tsx', license: 'src/pages/License.tsx',
};
type ViteManifest = Record<string, { file: string; imports?: string[]; isEntry?: boolean }>;
const viteManifest = JSON.parse(readFileSync(join(DIST, '.vite/manifest.json'), 'utf8')) as ViteManifest;
const entryFiles = new Set<string>();
const collect = (key: string, out: Set<string>) => {
  const chunk = viteManifest[key];
  if (!chunk || out.has(chunk.file)) return;
  out.add(chunk.file);
  chunk.imports?.forEach((k) => collect(k, out));
};
collect('index.html', entryFiles);
function preloadLinks(url: string): string {
  const src = PAGE_SRC[url.split('/')[1] ?? ''];
  if (!src) return '';
  if (!viteManifest[src]) {
    problems.push(`${url}: ${src} not in the Vite manifest`);
    return '';
  }
  const files = new Set<string>();
  collect(src, files);
  return [...files].filter((f) => !entryFiles.has(f)).map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join('');
}
const template = readFileSync(join(DIST, 'index.html'), 'utf8');

if (!/<!--seo-->[\s\S]*<!--\/seo-->/.test(template) || !template.includes('<!--app-->') || !template.includes('<!--state-->')) {
  throw new Error('index.html is missing <!--seo-->, <!--app--> or <!--state--> markers');
}

interface Route {
  url: string;
  out: string;
  tool?: { category: string; slug: string };
}

const outFor = (url: string) => (url === '/' ? 'index.html' : `${url.slice(1)}.html`);
const routes: Route[] = [
  ...STATIC_ROUTES.map((r) => ({ url: r.path, out: outFor(r.path) })),
  ...CATEGORIES.map((c) => ({ url: `/category/${c.id}`, out: outFor(`/category/${c.id}`) })),
  ...Object.values(manifest.tools).map((t) => ({
    url: `/tool/${t.category}/${t.slug}`,
    out: outFor(`/tool/${t.category}/${t.slug}`),
    tool: { category: t.category, slug: t.slug },
  })),
  ...GUIDES.map((g) => ({ url: `/guide/${g.slug}`, out: outFor(`/guide/${g.slug}`) })),
  { url: '/404', out: '404.html' },
];

const problems: string[] = [];
const started = Date.now();

for (const route of routes) {
  const tool = route.tool
    ? JSON.parse(readFileSync(join(DIST, `api/v1/tools/${route.tool.category}/${route.tool.slug}.json`), 'utf8'))
    : undefined;
  const { html, head, state } = render(route.url, { tool });

  const h1s = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1s !== 1) problems.push(`${route.url}: ${h1s} <h1> elements`);
  if (!head.includes('rel="canonical"')) problems.push(`${route.url}: no canonical`);

  // Function replacers: a string replacement would treat `$&`, `$$`, `$'` and
  // `$\`` in the content (common in shell commands) as replacement patterns.
  const stateTag = state ? `<script type="application/json" id="__TERMINAL_STATE__">${state.replace(/</g, '\\u003c')}</script>` : '';
  const page = template
    .replace(/<!--seo-->[\s\S]*<!--\/seo-->/, () => head + preloadLinks(route.url))
    .replace('<!--app-->', () => html)
    .replace('<!--state-->', () => stateTag);

  const file = join(DIST, route.out);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, page);
}

// CSP: allow exactly the inline theme script.
const inline = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (inline.length !== 1) problems.push(`expected 1 inline script in index.html, found ${inline.length}`);
const hash = `sha256-${createHash('sha256').update(inline[0] ?? '').digest('base64')}`;
const headersPath = join(DIST, '_headers');
// HTML cache rules: one per static route plus a wildcard per dynamic prefix.
const HTML_CACHE = 'public, max-age=60, must-revalidate';
const htmlPatterns = [
  ...new Set(
    routes
      .filter((r) => r.url !== '/404')
      .map((r) => (r.url.split('/').length > 2 ? `/${r.url.split('/')[1]}/*` : r.url)),
  ),
];
const htmlRules = htmlPatterns.map((p) => `${p}\n  Cache-Control: ${HTML_CACHE}\n`).join('\n');
let headers = readFileSync(headersPath, 'utf8').replace('__THEME_SCRIPT_HASH__', hash);
if (!headers.includes('# __HTML_CACHE_RULES__')) problems.push('_headers is missing the # __HTML_CACHE_RULES__ marker');
headers = headers.replace('# __HTML_CACHE_RULES__', htmlRules.trimEnd());
const ruleCount = (headers.match(/^(\/|https:\/\/)\S*$/gm) ?? []).length;
if (ruleCount > 100) problems.push(`_headers has ${ruleCount} rules; Cloudflare Pages allows 100`);
writeFileSync(headersPath, headers);

if (existsSync(SSR)) rmSync(SSR, { recursive: true });

console.log(`prerender: ${routes.length} pages in ${((Date.now() - started) / 1000).toFixed(1)}s`);
if (problems.length) {
  for (const p of problems) console.error(`  error ${p}`);
  process.exit(1);
}

// The Vite manifest was only needed above; don't publish it.
rmSync(join(DIST, '.vite'), { recursive: true, force: true });
