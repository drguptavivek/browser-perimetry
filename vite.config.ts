import { readFileSync } from 'node:fs';
import adapter from '@sveltejs/adapter-node';
import { withPwa } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };

/** Offline navigation to a page never opened online: every route is client-only, so the home shell can render it. */
const offlineShell = { handlerDidError: async () => caches.match('/', { cacheName: 'pages' }) };

export default defineConfig({
	plugins: [
		// Absolute asset URLs let the cached '/' shell stand in for any route while offline (see handlerDidError).
		withPwa({ adapter: adapter({ out: 'build' }), paths: { relative: false } }, {
			registerType: 'autoUpdate',
			manifest: {
				name: 'Perimetry Screening',
				short_name: 'Perimetry',
				description: 'Browser-based suprathreshold 24-2 perimetry screening tool.',
				display: 'standalone',
				orientation: 'landscape',
				background_color: '#0b0f14',
				theme_color: '#0b0f14',
				icons: [
					{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
					{ src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
					{ src: '/icons/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
				]
			},
			generateSW: {
				// No page is prerendered, so the integration's default prerendered glob matches nothing.
				globStrict: false,
				// adapter-node serves the HTML shell dynamically, so there is no static fallback page to precache.
				// Navigations are cached at runtime instead: once a page has been loaded online through the
				// service worker, a reload while offline is served from that cache (the app itself is client-only).
				navigateFallback: null,
				runtimeCaching: [
					{
						urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
						// API calls must always hit the network (or fail loudly) so the offline queue
						// (src/lib/offline) is the single source of truth for retries.
						handler: 'NetworkOnly'
					},
					{
						urlPattern: ({ request }) => request.mode === 'navigate',
						handler: 'NetworkFirst',
						options: { cacheName: 'pages', networkTimeoutSeconds: 4, expiration: { maxEntries: 50 }, plugins: [offlineShell] }
					}
				]
			}
		})
	],
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version)
	}
});
