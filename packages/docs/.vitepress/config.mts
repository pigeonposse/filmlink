import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitepress'
import llmstxtPlugin from 'vitepress-plugin-llmstxt'

const VERSION = JSON.parse(
	readFileSync( new URL( '../../lib/package.json', import.meta.url ), 'utf8' ),
).version
const REPO = 'https://github.com/pigeonposse/filmlink'
const SITE_URL = 'https://filmlink.pigeonposse.com'

export default defineConfig( {
	title       : 'Filmlink',
	titleTemplate : ':title · Filmlink',
	description : 'The story-to-screen engine for JavaScript. Read a manuscript, break down a screenplay, board it, light it, voice it and ship it as PDF. Provider-agnostic and offline-first.',
	lang        : 'en-US',
	cleanUrls   : true,
	vite        : {
		plugins : [
			llmstxtPlugin( { hostname: SITE_URL } ),
		],
	},
	lastUpdated : true,
	head        : [
		[ 'link', { rel: 'icon', type: 'image/png', href: '/logo.png' } ],
		[ 'meta', { name: 'theme-color', content: '#0b0b0c' } ],
		[ 'meta', { property: 'og:type', content: 'website' } ],
		[ 'meta', { property: 'og:title', content: 'Filmlink, the story-to-screen engine' } ],
		[ 'meta', { property: 'og:image', content: '/banner.png' } ],
		[ 'meta', { name: 'twitter:card', content: 'summary_large_image' } ],
	],
	themeConfig : {
		logo     : '/logo.png',
		siteTitle: false,
		search   : { provider: 'local' },
		nav      : [
			{ text: 'Guide', link: '/guide/', activeMatch: '/guide/' },
			{ text: 'API', link: '/api/', activeMatch: '/api/' },
			{ text: 'AI agents', link: '/guide/ai-agents' },
			{
				text  : VERSION,
				items : [
					{ text: 'Changelog', link: `${REPO}/releases` },
					{ text: 'Contributing', link: `${REPO}/blob/main/CONTRIBUTING.md` },
					{ text: 'npm', link: 'https://www.npmjs.com/package/filmlink' },
				],
			},
		],
		sidebar : {
			'/' : [
				{
					text  : 'Introduction',
					items : [
						{ text: 'Getting started', link: '/guide/' },
						{ text: 'Providers', link: '/guide/providers' },
					],
				},
				{
					text  : 'Engines',
					items : [
						{ text: 'Node engine', link: '/guide/engine' },
						{ text: 'Narrative', link: '/guide/narrative' },
						{ text: 'Screen & production', link: '/guide/screen' },
						{ text: 'Storyboard', link: '/guide/storyboard' },
						{ text: 'Visual <span class="fl-beta">beta</span>', link: '/guide/visual' },
						{ text: 'Audio & video', link: '/guide/audio-video' },
						{ text: 'Documents', link: '/guide/documents' },
					],
				},
				{
					text  : 'Reference',
					items : [
						{ text: 'API', link: '/api/' },
						{ text: 'AI agents & skill', link: '/guide/ai-agents' },
					],
				},
			],
		},
		socialLinks : [
			{ icon: 'github', link: REPO },
			{ icon: 'npm', link: 'https://www.npmjs.com/package/filmlink' },
			{ icon: 'x', link: 'https://twitter.com/pigeonposse_' },
			{ icon: 'instagram', link: 'https://www.instagram.com/pigeon.posse/' },
			{ icon: 'medium', link: 'https://medium.com/@pigeonposse' },
			{
				icon : { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>' },
				link : 'https://pigeonposse.com/?popup=donate',
				ariaLabel: 'Donate',
			},
		],
		editLink : { pattern: `${REPO}/edit/main/packages/docs/:path`, text: 'Edit this page on GitHub' },
		footer   : {
			message   : 'Released under the <a href="https://github.com/pigeonposse/filmlink/blob/main/LICENSE">MIT License</a>.',
			copyright : 'Copyright © 2026 <a href="https://pigeonposse.com">PigeonPosse</a>',
		},
		outline : { level: [ 2, 3 ] },
	},
} )
