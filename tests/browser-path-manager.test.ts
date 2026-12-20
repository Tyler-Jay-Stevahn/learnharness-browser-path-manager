import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { activate } from "../src/backend.ts";
import {
	buildBrowserTestArgs,
	buildCandidates,
	detectChromiumBrowsers,
	formatBrowserTestSuccess,
	resolveBrowserSelection,
	testBrowserExecutable,
} from "../src/browsers.ts";
import { createSettingsStore } from "../src/settings-store.ts";
import { sanitizeBrowserPathSettings, sanitizeExecutablePath } from "../src/shared.ts";

test("sanitizeExecutablePath trims quotes and rejects control characters", () => {
	assert.equal(sanitizeExecutablePath('  "/usr/bin/brave-browser"  '), "/usr/bin/brave-browser");
	assert.equal(sanitizeExecutablePath("'/snap/bin/brave'"), "/snap/bin/brave");
	assert.equal(sanitizeExecutablePath("/usr/bin/brave\0evil"), "");
	assert.equal(sanitizeExecutablePath("/usr/bin/brave\nnewline"), "");
	assert.equal(sanitizeExecutablePath(null), "");
});

test("sanitizeBrowserPathSettings falls back to defaults for invalid values", () => {
	assert.deepEqual(sanitizeBrowserPathSettings({ mode: "bogus", selectedPath: 123 }), {
		mode: "auto",
		selectedPath: "",
		customPath: "",
	});
	assert.deepEqual(
		sanitizeBrowserPathSettings({ mode: "custom", customPath: ' "/opt/brave" ' }),
		{ mode: "custom", selectedPath: "", customPath: "/opt/brave" },
	);
});

test("detectChromiumBrowsers deduplicates symlinks and preserves priority order", () => {
	const candidates = [
		{ name: "Brave", path: "/usr/bin/brave-browser" },
		{ name: "Brave", path: "/usr/bin/brave-browser-stable" },
		{ name: "Vivaldi", path: "/usr/bin/vivaldi-stable" },
		{ name: "Google Chrome", path: "/usr/bin/google-chrome" },
	];
	const existing = new Set(["/usr/bin/brave-browser", "/usr/bin/brave-browser-stable", "/usr/bin/vivaldi-stable"]);
	const realpaths: Record<string, string> = {
		"/usr/bin/brave-browser": "/opt/brave.com/brave/brave-browser",
		"/usr/bin/brave-browser-stable": "/opt/brave.com/brave/brave-browser",
		"/usr/bin/vivaldi-stable": "/opt/vivaldi/vivaldi",
	};
	const detected = detectChromiumBrowsers({
		platform: "linux",
		candidates,
		isUsable: (p) => existing.has(p),
		realpath: (p) => realpaths[p] ?? p,
	});
	assert.deepEqual(detected, [
		{ name: "Brave", path: "/usr/bin/brave-browser" },
		{ name: "Vivaldi", path: "/usr/bin/vivaldi-stable" },
	]);
});

test("buildCandidates includes platform-specific Brave paths for Linux, macOS, and Windows", () => {
	assert.ok(buildCandidates("linux").some((c) => c.path === "/usr/bin/brave-browser"));
	assert.ok(buildCandidates("darwin").some((c) => c.path.includes("Brave Browser.app")));
	assert.ok(
		buildCandidates("win32", { PROGRAMFILES: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\Test\\AppData\\Local" })
			.some((c) => c.path.endsWith("brave.exe")),
	);
});

test("buildBrowserTestArgs and formatBrowserTestSuccess use headless probe on Windows and --version on POSIX", () => {
	const winArgs = buildBrowserTestArgs("win32");
	assert.ok(winArgs.includes("--headless=new"));
	assert.ok(winArgs.includes("--dump-dom"));
	assert.ok(!winArgs.includes("--version"));
	assert.equal(
		formatBrowserTestSuccess("win32", "<html><head></head><body></body></html>", ""),
		"Headless browser launch succeeded",
	);

	assert.deepEqual(buildBrowserTestArgs("linux"), ["--version"]);
	assert.deepEqual(buildBrowserTestArgs("darwin"), ["--version"]);
	assert.equal(
		formatBrowserTestSuccess("linux", "Brave Browser 159.1.101.63\n", ""),
		"Brave Browser 159.1.101.63",
	);
	assert.equal(
		formatBrowserTestSuccess("darwin", "", ""),
		"Executable responded successfully",
	);
});

test("resolveBrowserSelection handles auto, detected, and custom modes", () => {
	const detected = [
		{ name: "Brave", path: "/usr/bin/brave-browser" },
		{ name: "Chromium", path: "/usr/bin/chromium" },
	];
	const usable = new Set(["/usr/bin/brave-browser", "/usr/bin/chromium", "/opt/custom-browser"]);

	const autoRes = resolveBrowserSelection({ mode: "auto", selectedPath: "", customPath: "" }, detected, {
		isUsable: (p) => usable.has(p),
	});
	assert.equal(autoRes.ready, true);
	assert.equal(autoRes.activePath, "/usr/bin/brave-browser");

	const customOk = resolveBrowserSelection(
		{ mode: "custom", selectedPath: "", customPath: "/opt/custom-browser" },
		detected,
		{ isUsable: (p) => usable.has(p) },
	);
	assert.equal(customOk.ready, true);
	assert.equal(customOk.activePath, "/opt/custom-browser");

	const customMissing = resolveBrowserSelection(
		{ mode: "custom", selectedPath: "", customPath: "/nope/browser" },
		detected,
		{ isUsable: (p) => usable.has(p) },
	);
	assert.equal(customMissing.ready, false);
	assert.ok(customMissing.error?.includes("/nope/browser"));
});

test("settings store persists atomically and backend applies/restores CHROME_PATH cleanly", async () => {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-bpm-test-"));
	const fakeBin = path.join(tmpDir, "fake-browser.sh");
	fs.writeFileSync(fakeBin, "#!/bin/sh\necho 'Fake Chromium 1.2.3'\n", { mode: 0o755 });

	const prevHad = Object.prototype.hasOwnProperty.call(process.env, "CHROME_PATH");
	const prevVal = process.env.CHROME_PATH;
	process.env.CHROME_PATH = "/inherited/chrome";

	try {
		const store = createSettingsStore(tmpDir);
		assert.deepEqual(store.read(), { mode: "auto", selectedPath: "", customPath: "" });
		const saved = store.patch({ mode: "custom", customPath: fakeBin });
		assert.equal(saved.mode, "custom");
		assert.equal(saved.customPath, fakeBin);

		const handlers = new Map<string, (input?: unknown) => unknown>();
		const cleanups: Array<() => void | Promise<void>> = [];
		const ac = new AbortController();
		activate({
			directory: tmpDir,
			dataDirectory: tmpDir,
			signal: ac.signal,
			handle(name: string, fn: (input?: unknown) => unknown) {
				handlers.set(name, fn);
			},
			events: { emit() {}, on: () => () => {} },
			cleanup(fn: () => void | Promise<void>) {
				cleanups.push(fn);
			},
		} as never);

		assert.equal(process.env.CHROME_PATH, fakeBin);

		const status = handlers.get("getStatus")?.() as { ready: boolean; activePath: string; inheritedChromePath: string };
		assert.equal(status.ready, true);
		assert.equal(status.activePath, fakeBin);
		assert.equal(status.inheritedChromePath, "/inherited/chrome");

		const tested = await testBrowserExecutable(fakeBin);
		assert.equal(tested.ok, true);
		assert.equal(tested.version, "Fake Chromium 1.2.3");

		ac.abort();
		for (const fn of cleanups) await fn();
		assert.equal(process.env.CHROME_PATH, "/inherited/chrome");
	} finally {
		if (prevHad && prevVal !== undefined) process.env.CHROME_PATH = prevVal;
		else delete process.env.CHROME_PATH;
		fs.rmSync(tmpDir, { recursive: true, force: true });
	}
});
