import colors from 'tailwindcss/colors';
import defaultTheme from 'tailwindcss/defaultTheme';
import plugin from 'tailwindcss/plugin';

import { scaleFontSizes, scaleLineHeights } from './lib/type-scale.js';

/** @type {import('tailwindcss').Config} */
export default {
	content: ['./{com,desktop}/**/*.{ts,tsx}'],
	theme: {
		// Every text size and fixed line height follows the font size setting
		// (bmsimp/deck#135). Add new ones here, not as arbitrary values.
		fontSize: scaleFontSizes({
			...defaultTheme.fontSize,
			de: ['0.8125rem', '1.25rem'],
			// Post body and author line, Bluesky's 15/20px
			post: ['0.9375rem', '1.25rem'],
			// Reason rows, action counts and the thread's main post metadata
			meta: '13.1px',
			// The thread's main post
			anchor: '16.9px',
			// The LIVE badge on an avatar
			live: ['0.5rem', '0.625rem'],
			// Profile hover card
			'card-name': '1.0625rem',
			'card-handle': '0.9375rem',
			'card-badge': '0.6875rem',
		}),
		lineHeight: scaleLineHeights({
			...defaultTheme.lineHeight,
			reason: '17px',
			anchor: '23px',
			'card-bio': '1.1875rem',
		}),
		extend: {
			zIndex: {
				1: '1',
				2: '2',
			},
			spacing: {
				0.75: '0.1875rem',
				7.5: '1.875rem',
				13: '3.25rem',
				17: '4.24rem',
				22: '5.5rem',
				30: '7.5rem',
				84: '21rem',
				120: '30rem',
			},
			borderWidth: {
				3: '3px',
			},
			minWidth: {
				14: '3.5rem',
				16: '4rem',
			},
			minHeight: {
				16: '4rem',
			},
			maxHeight: {
				141: '35.25rem',
				'50vh': '50vh',
			},
			flexGrow: {
				2: '2',
				4: '4',
			},
			aspectRatio: {
				banner: '3 / 1',
			},
			keyframes: {
				// The like heart's pop and the like count's roll (bmsimp/deck#130).
				// Only used behind `motion-safe:`.
				'like-pop': {
					'0%': { transform: 'scale(1)' },
					'35%': { transform: 'scale(1.3)' },
					'70%': { transform: 'scale(0.9)' },
					'100%': { transform: 'scale(1)' },
				},
				'count-in-up': {
					from: { transform: 'translateY(100%)', opacity: '0' },
					to: { transform: 'none', opacity: '1' },
				},
				'count-out-up': {
					from: { transform: 'none', opacity: '1' },
					to: { transform: 'translateY(-100%)', opacity: '0' },
				},
				'count-in-down': {
					from: { transform: 'translateY(-100%)', opacity: '0' },
					to: { transform: 'none', opacity: '1' },
				},
				'count-out-down': {
					from: { transform: 'none', opacity: '1' },
					to: { transform: 'translateY(100%)', opacity: '0' },
				},
				indeterminate: {
					'0%': {
						translate: '-100%',
					},
					'100%': {
						translate: '400%',
					},
				},
			},
			animation: {
				'like-pop': 'like-pop 320ms cubic-bezier(0.3, 0, 0.3, 1)',
				'count-in-up': 'count-in-up 260ms ease-out both',
				'count-out-up': 'count-out-up 260ms ease-out both',
				'count-in-down': 'count-in-down 260ms ease-out both',
				'count-out-down': 'count-out-down 260ms ease-out both',
				indeterminate: 'indeterminate 1s linear infinite',
			},
			boxShadow: {
				menu: 'rgba(var(--primary) / 0.2) 0px 0px 15px, rgba(var(--primary) / 0.15) 0px 0px 3px 1px',
			},
			dropShadow: {
				DEFAULT: ['0 1px 2px rgb(0 0 0 / .3)', '0 1px 1px rgb(0 0 0 / .1)'],
			},
		},
		colors: {
			accent: {
				DEFAULT: 'rgb(var(--accent))',
				dark: 'rgb(var(--accent-dark))',
				fg: 'rgb(var(--accent-fg) / <alpha-value>)',
			},
			button: {
				DEFAULT: 'rgb(var(--button) / <alpha-value>)',
				fg: 'rgb(var(--button-fg) / <alpha-value>)',
			},
			unread: 'rgb(var(--unread) / <alpha-value>)',
			badge: 'rgb(var(--badge) / <alpha-value>)',
			hinted: {
				DEFAULT: 'rgb(var(--hinted))',
			},
			background: {
				DEFAULT: 'rgb(var(--background))',
				dark: 'rgb(var(--background-dark))',
			},
			primary: {
				DEFAULT: 'rgb(var(--primary))',
				fg: 'rgb(var(--primary-fg))',
			},
			secondary: {
				DEFAULT: 'rgb(var(--secondary))',
				fg: 'rgb(var(--secondary-fg))',
			},
			muted: {
				DEFAULT: 'rgb(var(--muted))',
				fg: 'rgb(var(--muted-fg))',
			},
			input: 'rgb(var(--input))',
			divider: 'rgb(var(--divider))',
			link: 'rgb(var(--link) / <alpha-value>)',
			positive: 'rgb(var(--positive) / <alpha-value>)',
			negative: 'rgb(var(--negative) / <alpha-value>)',
			danger: 'rgb(var(--danger) / <alpha-value>)',
			like: 'rgb(var(--like) / <alpha-value>)',
			action: 'rgb(var(--action) / <alpha-value>)',
			thread: 'rgb(var(--thread-line) / <alpha-value>)',

			transparent: 'transparent',
			black: colors.black,
			white: colors.white,
			gray: colors.zinc,
			red: colors.red,
			green: colors.green,
		},
		fontFamily: {
			sans: `InterVariable, ui-sans-serif, system-ui, sans-serif, "Noto Color Emoji", "Twemoji Mozilla"`,
			mono: `"JetBrains Mono NL", ui-monospace, monospace`,
		},
	},
	corePlugins: {
		outlineStyle: false,
	},
	darkMode: ['class', '.is-dark'],
	plugins: [
		plugin(({ addVariant, addUtilities }) => {
			addVariant('modal', '&:modal');
			addVariant('focus-within', '&:has(:focus-visible)');

			addUtilities({
				'.scrollbar-hide': {
					'-ms-overflow-style': 'none',
					'scrollbar-width': 'none',

					'&::-webkit-scrollbar': {
						display: 'none',
					},
				},

				'.outline-none': { 'outline-style': 'none' },
				'.outline': { 'outline-style': 'solid' },
				'.outline-dashed': { 'outline-style': 'dashed' },
				'.outline-dotted': { 'outline-style': 'dotted' },
				'.outline-double': { 'outline-style': 'double' },
			});
		}),
	],
};
