/** Atomic JSON settings persistence under ctx.dataDirectory. */
import fs from "node:fs";
import path from "node:path";
import {
	DEFAULT_BROWSER_PATH_SETTINGS,
	sanitizeBrowserPathSettings,
	type BrowserPathSettings,
} from "./shared.ts";

export interface SettingsStore {
	read(): BrowserPathSettings;
	patch(input: unknown): BrowserPathSettings;
}

export function createSettingsStore(dataDirectory: string): SettingsStore {
	const filePath = path.join(dataDirectory, "settings.json");

	function read(): BrowserPathSettings {
		try {
			const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
			return sanitizeBrowserPathSettings(raw);
		} catch {
			return { ...DEFAULT_BROWSER_PATH_SETTINGS };
		}
	}

	function write(settings: BrowserPathSettings): void {
		fs.mkdirSync(dataDirectory, { recursive: true });
		const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
		fs.writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
		fs.renameSync(tmp, filePath);
	}

	function patch(input: unknown): BrowserPathSettings {
		const current = read();
		const rec = input && typeof input === "object" && !Array.isArray(input)
			? (input as Record<string, unknown>)
			: {};
		const merged = sanitizeBrowserPathSettings({
			mode: "mode" in rec ? rec.mode : current.mode,
			selectedPath: "selectedPath" in rec ? rec.selectedPath : current.selectedPath,
			customPath: "customPath" in rec ? rec.customPath : current.customPath,
		});
		write(merged);
		return merged;
	}

	return { read, patch };
}
