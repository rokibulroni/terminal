import { createElement, type ComponentType } from 'react';

/**
 * A route component whose code lives in its own chunk, without breaking
 * hydration of prerendered HTML: callers `preload()` it before rendering
 * (the prerenderer loads every route, the browser loads the current one
 * before hydrateRoot), so the first render is synchronous and identical to
 * the server's. Later navigations suspend until the chunk arrives.
 */
export interface LazyRoute {
  (): JSX.Element;
  preload: () => Promise<void>;
}

export function lazyRoute(load: () => Promise<ComponentType>): LazyRoute {
  let Component: ComponentType | null = null;
  let pending: Promise<void> | null = null;
  const preload = () =>
    (pending ??= load().then((c) => {
      Component = c;
    }));
  const Route = (() => {
    if (!Component) throw preload();
    return createElement(Component);
  }) as LazyRoute;
  Route.preload = preload;
  return Route;
}
