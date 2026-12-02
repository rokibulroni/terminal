import { Suspense, type ReactNode } from 'react';
import { Routes, Route, useLocation, matchRoutes } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Layout } from '@/components/layout/Layout';
import { ScrollToTop } from '@/components/ScrollToTop';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import NotFound from '@/pages/NotFound';
import { lazyRoute, type LazyRoute } from '@/lib/lazy-route';

// Every page is its own chunk. Paths and loaders live in one table so the
// browser can preload the current page before hydrating (see main.tsx).
const ROUTES: { path: string; Page: LazyRoute }[] = [
  { path: '/', Page: lazyRoute(() => import('@/pages/Dashboard').then((m) => m.Dashboard)) },
  { path: '/category/:category', Page: lazyRoute(() => import('@/pages/CategoryPage').then((m) => m.CategoryPage)) },
  { path: '/tool/:category/:tool', Page: lazyRoute(() => import('@/components/tool/ToolPage').then((m) => m.ToolPage)) },
  { path: '/guides', Page: lazyRoute(() => import('@/pages/Guides').then((m) => m.GuidesPage)) },
  { path: '/guide/:slug', Page: lazyRoute(() => import('@/pages/Guide').then((m) => m.GuidePage)) },
  { path: '/glossary', Page: lazyRoute(() => import('@/pages/Glossary').then((m) => m.GlossaryPage)) },
  { path: '/practice', Page: lazyRoute(() => import('@/pages/PracticePage').then((m) => m.default)) },
  { path: '/favorites', Page: lazyRoute(() => import('@/pages/Favorites').then((m) => m.FavoritesPage)) },
  { path: '/developers', Page: lazyRoute(() => import('@/pages/Developers').then((m) => m.DevelopersPage)) },
  { path: '/agents', Page: lazyRoute(() => import('@/pages/Agents').then((m) => m.AgentsPage)) },
  { path: '/about', Page: lazyRoute(() => import('@/pages/About').then((m) => m.AboutPage)) },
  { path: '/how-to-use', Page: lazyRoute(() => import('@/pages/HowToUse').then((m) => m.HowToUsePage)) },
  { path: '/contribute', Page: lazyRoute(() => import('@/pages/Contribute').then((m) => m.ContributePage)) },
  { path: '/contact', Page: lazyRoute(() => import('@/pages/Contact').then((m) => m.ContactPage)) },
  { path: '/privacy', Page: lazyRoute(() => import('@/pages/PrivacyPolicy').then((m) => m.PrivacyPolicyPage)) },
  { path: '/terms', Page: lazyRoute(() => import('@/pages/Terms').then((m) => m.TermsPage)) },
  { path: '/disclaimer', Page: lazyRoute(() => import('@/pages/Disclaimer').then((m) => m.DisclaimerPage)) },
  { path: '/license', Page: lazyRoute(() => import('@/pages/License').then((m) => m.LicensePage)) },
];

/** Loads the chunk of the page at `pathname` (no-op for unknown paths). */
export function preloadRoute(pathname: string): Promise<void> {
  const match = matchRoutes(ROUTES, pathname);
  return match ? match[0].route.Page.preload() : Promise.resolve();
}

/** Loads every page chunk; used by the prerenderer. */
export function preloadAllRoutes(): Promise<void> {
  return Promise.all(ROUTES.map((r) => r.Page.preload())).then(() => undefined);
}

export function AppRoutes() {
  const { pathname } = useLocation();
  return (
    <Layout>
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={null}>
          <Routes>
            {ROUTES.map(({ path, Page }) => (
              <Route key={path} path={path} element={<Page />} />
            ))}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

/** Providers shared by the browser entry and the prerenderer. The router is supplied by the caller. */
export function AppProviders({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <TooltipProvider delayDuration={300}>
        <Toaster position="bottom-center" />
        <ScrollToTop />
        {children}
      </TooltipProvider>
    </QueryClientProvider>
  );
}
