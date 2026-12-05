import { lazy } from 'react';
import { preloadCarModel } from '../three/playground/modelCache';

/* ─────────────────────────────────────────────────────────────
   Route-level code splitting. Each page is its own chunk, so
   three.js and the garage code only download when needed.

   preloadRoute() warms a page's chunk — call it on hover/focus of
   a link. With { assets: true } (used while the page-transition
   loader plays) it also starts streaming the playground car model.
   ───────────────────────────────────────────────────────────── */

const loaders = {
  '/': () => import('../App.jsx'),
  '/home': () => import('../App.jsx'),
  '/playground': () => import('../views/Playground.jsx'),
  '/about': () => import('../views/About.jsx'),
  '/contact': () => import('../views/Contact.jsx'),
};

export const HomePage = lazy(loaders['/']);
export const PlaygroundPage = lazy(loaders['/playground']);
export const AboutPage = lazy(loaders['/about']);
export const ContactPage = lazy(loaders['/contact']);

/**
 * @param {string} path
 * @param {{ assets?: boolean }} [opts] also start heavy assets (the car
 *        model). Only do this once navigation is certain — not on hover.
 */
export function preloadRoute(path, { assets = false } = {}) {
  const load = loaders[path];
  if (!load) return;
  load().catch(() => {});
  if (assets && path === '/playground') preloadCarModel();
}
