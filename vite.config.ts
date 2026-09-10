import { readFileSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { SvelteKitPWA } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };

export default defineConfig({
	plugins: [
		sveltekit(),
		SvelteKitPWA({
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
			workbox: {
				navigateFallback: '/',
				// The app shell is precached; API calls must always hit the network (or fail loudly)
				// so the offline queue (src/lib/offline) is the single source of truth for retries.
				runtimeCaching: [
					{
						urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
						handler: 'NetworkOnly'
					}
				]
			}
		})
	],
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version)
	}
});
