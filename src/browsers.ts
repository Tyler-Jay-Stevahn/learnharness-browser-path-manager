/** Cross-platform Chromium browser discovery and safe executable verification. */
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { BrowserPathSettings, BrowserTestResult, DetectedBrowser } from "./shared.ts";

export interface BrowserCandidate {
	name: string;
	path: string;
}

/** Ordered Chromium-based browser candidates per OS (Brave prioritized on Linux/macOS/Windows). */
export function buildCandidates(
	platform: NodeJS.Platform = process.platform,
	env: NodeJS.ProcessEnv = process.env,
): BrowserCandidate[] {
	if (platform === "win32") {
		const pf = env.PROGRAMFILES || "C:\\Program Files";
		const pf86 = env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)";
		const local = env.LOCALAPPDATA || "";
		const roots = [pf, pf86, ...(local ? [local] : [])];
		const specs: Array<{ name: string; rel: string }> = [
			{ name: "Brave", rel: path.win32.join("BraveSoftware", "Brave-Browser", "Application", "brave.exe") },
			{ name: "Brave Beta", rel: path.win32.join("BraveSoftware", "Brave-Browser-Beta", "Application", "brave.exe") },
			{ name: "Brave Nightly", rel: path.win32.join("BraveSoftware", "Brave-Browser-Nightly", "Application", "brave.exe") },
			{ name: "Vivaldi", rel: path.win32.join("Vivaldi", "Application", "vivaldi.exe") },
			{ name: "Microsoft Edge", rel: path.win32.join("Microsoft", "Edge", "Application", "msedge.exe") },
			{ name: "Chromium", rel: path.win32.join("Chromium", "Application", "chrome.exe") },
			{ name: "Google Chrome", rel: path.win32.join("Google", "Chrome", "Application", "chrome.exe") },
			{ name: "Opera", rel: path.win32.join("Programs", "Opera", "opera.exe") },
		];
		const out: BrowserCandidate[] = [];
		for (const spec of specs) {
			for (const root of roots) {
				out.push({ name: spec.name, path: path.win32.join(root, spec.rel) });
			}
		}
		return out;
	}

	if (platform === "darwin") {
		return [
			{ name: "Brave", path: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" },
			{ name: "Brave Beta", path: "/Applications/Brave Browser Beta.app/Contents/MacOS/Brave Browser Beta" },
			{ name: "Brave Nightly", path: "/Applications/Brave Browser Nightly.app/Contents/MacOS/Brave Browser Nightly" },
			{ name: "Vivaldi", path: "/Applications/Vivaldi.app/Contents/MacOS/Vivaldi" },
			{ name: "Microsoft Edge", path: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" },
			{ name: "Chromium", path: "/Applications/Chromium.app/Contents/MacOS/Chromium" },
			{ name: "Google Chrome", path: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" },
			{ name: "Opera", path: "/Applications/Opera.app/Contents/MacOS/Opera" },
		];
	}

	// Linux & other POSIX systems
	return [
		{ name: "Brave", path: "/usr/bin/brave-browser" },
		{ name: "Brave", path: "/usr/bin/brave-browser-stable" },
		{ name: "Brave", path: "/usr/bin/brave" },
		{ name: "Brave (Snap)", path: "/snap/bin/brave" },
		{ name: "Brave Beta", path: "/usr/bin/brave-browser-beta" },
		{ name: "Brave Nightly", path: "/usr/bin/brave-browser-nightly" },
		{ name: "Vivaldi", path: "/usr/bin/vivaldi-stable" },
		{ name: "Vivaldi", path: "/usr/bin/vivaldi" },
		{ name: "Microsoft Edge", path: "/usr/bin/microsoft-edge-stable" },
		{ name: "Microsoft Edge", path: "/usr/bin/microsoft-edge" },
		{ name: "Opera", path: "/usr/bin/opera" },
		{ name: "Chromium", path: "/usr/bin/chromium" },
		{ name: "Chromium", path: "/usr/bin/chromium-browser" },
		{ name: "Chromium (Snap)", path: "/snap/bin/chromium" },
		{ name: "Google Chrome", path: "/usr/bin/google-chrome-stable" },
		{ name: "Google Chrome", path: "/usr/bin/google-chrome" },
	];
}

export function isUsableExecutable(filePath: string, platform: NodeJS.Platform = process.platform): boolean {
	if (!filePath) return false;
	try {
		const stat = fs.statSync(filePath);
		if (!stat.isFile()) return false;
		if (platform !== "win32") {
			fs.accessSync(filePath, fs.constants.X_OK);
		}
		return true;
	} catch {
		return false;
	}
}

/** Detect installed Chromium browsers, deduplicating symlinks that resolve to the same binary. */
export function detectChromiumBrowsers(
	options?: {
		platform?: NodeJS.Platform;
		env?: NodeJS.ProcessEnv;
		candidates?: readonly BrowserCandidate[];
		isUsable?: (filePath: string) => boolean;
		realpath?: (filePath: string) => string;
	},
): DetectedBrowser[] {
	const platform = options?.platform ?? process.platform;
	const candidates = options?.candidates ?? buildCandidates(platform, options?.env ?? process.env);
	const checkUsable = options?.isUsable ?? ((p) => isUsableExecutable(p, platform));
	const resolveReal = options?.realpath ?? ((p) => {
		try {
			return fs.realpathSync(p);
		} catch {
			return p;
		}
	});

	const seenReal = new Set<string>();
	const found: DetectedBrowser[] = [];
	for (const candidate of candidates) {
		if (!checkUsable(candidate.path)) continue;
		const real = resolveReal(candidate.path);
		if (seenReal.has(real)) continue;
		seenReal.add(real);
		found.push({ name: candidate.name, path: candidate.path });
	}
	return found;
}

export interface ResolvedBrowserSelection {
	activePath: string | null;
	activeName: string | null;
	ready: boolean;
	error?: string;
}

/** Resolve the effective browser path for CHROME_PATH given saved settings and detected browsers. */
export function resolveBrowserSelection(
	settings: BrowserPathSettings,
	detected: readonly DetectedBrowser[],
	options?: {
		isUsable?: (filePath: string) => boolean;
	},
): ResolvedBrowserSelection {
	const checkUsable = options?.isUsable ?? ((p) => isUsableExecutable(p));

	if (settings.mode === "custom") {
		if (!settings.customPath) {
			return {
				activePath: null,
				activeName: null,
				ready: false,
				error: "Enter a Chromium-based browser executable path and click Save.",
			};
		}
		if (!checkUsable(settings.customPath)) {
			return {
				activePath: settings.customPath,
				activeName: "Custom",
				ready: false,
				error: `Executable not found or not runnable: ${settings.customPath}`,
			};
		}
		const match = detected.find((b) => b.path === settings.customPath);
		return {
			activePath: settings.customPath,
			activeName: match ? match.name : "Custom",
			ready: true,
		};
	}

	if (settings.mode === "detected" && settings.selectedPath) {
		const match = detected.find((b) => b.path === settings.selectedPath);
		if (checkUsable(settings.selectedPath)) {
			return {
				activePath: settings.selectedPath,
				activeName: match ? match.name : "Selected browser",
				ready: true,
			};
		}
		return {
			activePath: settings.selectedPath,
			activeName: match ? match.name : null,
			ready: false,
			error: `Selected browser is no longer available at ${settings.selectedPath}. Choose another browser or switch to Auto-detect.`,
		};
	}

	// Auto-detect mode
	const first = detected[0];
	if (first) {
		return {
			activePath: first.path,
			activeName: first.name,
			ready: true,
		};
	}
	return {
		activePath: null,
		activeName: null,
		ready: false,
		error: "No supported Chromium browser (Brave, Vivaldi, Edge, Chromium, or Chrome) was auto-detected. Choose Custom executable path to enter one manually.",
	};
}

/** Build safe, non-GUI test arguments for verifying a Chromium browser binary. */
export function buildBrowserTestArgs(platform: NodeJS.Platform = process.platform): string[] {
	if (platform === "win32") {
		// Windows Chromium binaries are GUI-subsystem executables: bare `--version`
		// can open a visible browser window or produce empty stdout. A headless
		// `--dump-dom about:blank` probe stays invisible and proves headless launch works.
		return [
			"--headless=new",
			"--disable-gpu",
			"--no-first-run",
			"--no-default-browser-check",
			"--dump-dom",
			"about:blank",
		];
	}
	return ["--version"];
}

/** Format a clean status message from a successful browser probe. */
export function formatBrowserTestSuccess(
	platform: NodeJS.Platform,
	stdout: string,
	stderr: string,
): string {
	if (platform === "win32") {
		return "Headless browser launch succeeded";
	}
	const line = (stdout || stderr || "").trim().split(/\r?\n/)[0]?.trim();
	return line || "Executable responded successfully";
}

/** Safely probe the browser binary without a shell (`--version` on Linux/macOS, headless probe on Windows). */
export function testBrowserExecutable(
	filePath: string | null,
	options?: { platform?: NodeJS.Platform },
): Promise<BrowserTestResult> {
	const platform = options?.platform ?? process.platform;
	if (!filePath) {
		return Promise.resolve({
			ok: false,
			path: null,
			error: "No browser executable is currently selected.",
		});
	}
	if (!isUsableExecutable(filePath, platform)) {
		return Promise.resolve({
			ok: false,
			path: filePath,
			error: `Executable not found or not runnable: ${filePath}`,
		});
	}
	const args = buildBrowserTestArgs(platform);
	const timeout = platform === "win32" ? 10_000 : 6_000;
	return new Promise((resolve) => {
		execFile(
			filePath,
			args,
			{ timeout, maxBuffer: 64 * 1024, windowsHide: true },
			(error, stdout, stderr) => {
				if (error) {
					const detail = (stderr || error.message || "Could not launch browser executable").trim();
					resolve({ ok: false, path: filePath, error: detail });
					return;
				}
				resolve({
					ok: true,
					path: filePath,
					version: formatBrowserTestSuccess(platform, stdout, stderr),
				});
			},
		);
	});
}
