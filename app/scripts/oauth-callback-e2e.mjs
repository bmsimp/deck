// End-to-end check of the OAuth callback view against a running build, with
// fake parameters. A real sign-in isn't needed: reaching `unknown state
// provided` shows the parameters were read, and `missing parameters` shows they
// weren't.
//
//   pnpm -C app build && pnpm -C app preview --port 4173 &
//   PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs \
//     node app/scripts/oauth-callback-e2e.mjs http://localhost:4173
//
// Playwright isn't a dependency of the app; install it anywhere
// (`npm i playwright && npx playwright install --with-deps chromium`) and point
// PLAYWRIGHT_MODULE at it. Exits non-zero if any scenario fails.

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');

const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');

const FAKE = 'iss=https%3A%2F%2Fbsky.social&state=fake-state-value&code=fake-code-value';

/** Waits for the error card and returns its message. */
const readError = async (page) => {
	await page.getByText(`Couldn't sign you in`).waitFor({ timeout: 15_000 });
	return (await page.locator('h1 + p').textContent()).trim();
};

/** Changes the route without reloading the page, like an in-app navigation. */
const route = (page, to) => {
	return page.evaluate((to) => {
		history.pushState(null, '', to);
		dispatchEvent(new PopStateEvent('popstate'));
	}, to);
};

const scenarios = [
	{
		name: 'params in hash',
		expect: /unknown state provided/,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback#${FAKE}`);
			return readError(page);
		},
	},
	{
		name: 'params in query',
		expect: /unknown state provided/,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback?${FAKE}`);
			return readError(page);
		},
	},
	{
		name: 'view runs twice',
		expect: /unknown state provided/,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback#${FAKE}`);
			await readError(page);

			// Leave and come back within the same page load, so the view mounts again.
			await route(page, '/');
			await page.getByText(`Couldn't sign you in`).waitFor({ state: 'detached' });
			await route(page, '/oauth/callback');
			return readError(page);
		},
	},
	{
		name: 'no params',
		expect: /missing parameters.*Fragment had: none; query had: none; callback loads in this tab: 1\./,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback`);
			return readError(page);
		},
	},
	{
		name: 'partial params',
		expect: /missing parameters.*Fragment had: iss, state; query had: none; callback loads in this tab: 1\./,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback#iss=https%3A%2F%2Fbsky.social&state=fake-state-value`);
			return readError(page);
		},
	},
	{
		name: 'reload after failure',
		expect: /missing parameters.*Fragment had: none; query had: none; callback loads in this tab: 2\./,
		run: async (page) => {
			await page.goto(`${base}/oauth/callback#${FAKE}`);
			await readError(page);
			await page.reload();
			return readError(page);
		},
	},
];

const browser = await chromium.launch();
let failed = 0;

for (const scenario of scenarios) {
	// A fresh context per scenario: clean storage, and no service worker.
	const context = await browser.newContext({ serviceWorkers: 'block' });
	const page = await context.newPage();

	let message;
	try {
		message = await scenario.run(page);
	} catch (err) {
		message = `<${err.message.split('\n')[0]}>`;
	}

	const url = page.url().replace(base, '');
	const leaked = /fake-/.test(message);
	const scrubbed = !/fake-/.test(url);
	const pass = scenario.expect.test(message) && !leaked && scrubbed;

	if (!pass) {
		failed++;
	}

	console.log(`${pass ? 'PASS' : 'FAIL'}  ${scenario.name}`);
	console.log(`      message: ${message}`);
	console.log(`      url after: ${url}${scrubbed ? '' : '  (parameters not scrubbed)'}`);
	if (leaked) {
		console.log(`      parameter values leaked into the message`);
	}

	await context.close();
}

await browser.close();

console.log(`\n${scenarios.length - failed}/${scenarios.length} passed`);
process.exitCode = failed > 0 ? 1 : 0;
