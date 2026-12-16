/** Shared types, defaults, and pure validation helpers for Browser Path Manager. */

export type BrowserSelectionMode = "auto" | "detected" | "custom";

export interface BrowserPathSettings {
	/** "auto" selects the first detected Chromium browser; "detected" pins a detected path; "custom" uses customPath. */
	mode: BrowserSelectionMode;
	/** Executable path chosen from the auto-detected list when mode === "detected". */
	selectedPath: string;
	/** User-entered executable path when mode === "custom". */
	customPath: string;
}

export interface DetectedBrowser {
	/** Human-readable browser name (e.g. "Brave", "Vivaldi", "Chromium"). */
	name: string;
	/** Executable path on disk. */
	path: string;
}

export interface BrowserTestResult {
	ok: boolean;
	path: string | null;
	version?: string;
	error?: string;
}

export interface BrowserPathStatus {
	platform: string;
	settings: BrowserPathSettings;
	detected: DetectedBrowser[];
	/** Resolved executable path currently active for CHROME_PATH, or null if none found. */
	activePath: string | null;
	/** Display name of the active browser if recognized, or "Custom" / null. */
	activeName: string | null;
	/** Current process.env.CHROME_PATH value after plugin synchronization. */
	envChromePath: string | null;
	/** Original process.env.CHROME_PATH inherited from the shell before activation, if any. */
	inheritedChromePath: string | null;
	/** True when activePath exists as a readable regular file / executable on disk. */
	ready: boolean;
	/** Plain-English warning/error if no executable could be resolved. */
	error?: string;
}

export const DEFAULT_BROWSER_PATH_SETTINGS: BrowserPathSettings = {
	mode: "auto",
	selectedPath: "",
	customPath: "",
};

export function isBrowserSelectionMode(value: unknown): value is BrowserSelectionMode {
	return value === "auto" || value === "detected" || value === "custom";
}

export function sanitizeExecutablePath(value: unknown): string {
	if (typeof value !== "string") return "";
	// Strip surrounding quotes if the user pasted a quoted path from a terminal or file manager.
	let trimmed = value.trim();
	if (
		(trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)
		|| (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
	) {
		trimmed = trimmed.slice(1, -1).trim();
	}
	// Reject NUL bytes and control characters.
	if (/[\x00-\x1f\x7f]/.test(trimmed)) return "";
	return trimmed.slice(0, 1024);
}

export function sanitizeBrowserPathSettings(raw: unknown): BrowserPathSettings {
	const rec = raw && typeof raw === "object" && !Array.isArray(raw)
		? (raw as Record<string, unknown>)
		: {};
	const mode = isBrowserSelectionMode(rec.mode) ? rec.mode : DEFAULT_BROWSER_PATH_SETTINGS.mode;
	const selectedPath = sanitizeExecutablePath(rec.selectedPath);
	const customPath = sanitizeExecutablePath(rec.customPath);
	return { mode, selectedPath, customPath };
}
