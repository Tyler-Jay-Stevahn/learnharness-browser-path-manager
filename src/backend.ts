/** LearnHarness Browser Path Manager backend entrypoint. */
import type { PluginBackendContext } from "learnharness-plugin-api";
import {
	detectChromiumBrowsers,
	resolveBrowserSelection,
	testBrowserExecutable,
} from "./browsers.ts";
import { createSettingsStore } from "./settings-store.ts";
import type { BrowserPathStatus, BrowserTestResult, DetectedBrowser } from "./shared.ts";

export function activate(ctx: PluginBackendContext) {
	const settingsStore = createSettingsStore(ctx.dataDirectory);
	const hadInitialChromePath = Object.prototype.hasOwnProperty.call(process.env, "CHROME_PATH");
	const inheritedChromePath = typeof process.env.CHROME_PATH === "string" && process.env.CHROME_PATH.trim()
		? process.env.CHROME_PATH.trim()
		: null;

	let detected: DetectedBrowser[] = detectChromiumBrowsers();

	function syncChromePath(): BrowserPathStatus {
		const settings = settingsStore.read();
		const resolved = resolveBrowserSelection(settings, detected);

		if (resolved.ready && resolved.activePath) {
			process.env.CHROME_PATH = resolved.activePath;
		} else if (inheritedChromePath) {
			process.env.CHROME_PATH = inheritedChromePath;
		} else {
			delete process.env.CHROME_PATH;
		}

		const currentEnv = typeof process.env.CHROME_PATH === "string" && process.env.CHROME_PATH.trim()
			? process.env.CHROME_PATH.trim()
			: null;

		return {
			platform: process.platform,
			settings,
			detected,
			activePath: resolved.activePath,
			activeName: resolved.activeName,
			envChromePath: currentEnv,
			inheritedChromePath,
			ready: resolved.ready,
			...(resolved.error ? { error: resolved.error } : {}),
		};
	}

	// Apply CHROME_PATH immediately on activation so headless demo verification works right away.
	syncChromePath();

	ctx.cleanup(() => {
		if (hadInitialChromePath && inheritedChromePath !== null) {
			process.env.CHROME_PATH = inheritedChromePath;
		} else {
			delete process.env.CHROME_PATH;
		}
	});

	ctx.handle("getStatus", (): BrowserPathStatus => syncChromePath());

	ctx.handle("rescan", (): BrowserPathStatus => {
		detected = detectChromiumBrowsers();
		const next = syncChromePath();
		ctx.events.emit("status", next);
		return next;
	});

	ctx.handle("saveSettings", (input): BrowserPathStatus => {
		settingsStore.patch(input);
		detected = detectChromiumBrowsers();
		const next = syncChromePath();
		ctx.events.emit("status", next);
		return next;
	});

	ctx.handle("testBrowser", async (): Promise<BrowserTestResult> => {
		const current = syncChromePath();
		return testBrowserExecutable(current.activePath);
	});
}
