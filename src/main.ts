/** LearnHarness Browser Path Manager frontend entrypoint. */
import type { PluginFrontendContext } from "learnharness-plugin-api";
import { mountSettingsView } from "./settings-ui.ts";
import type { BrowserPathSettings, BrowserPathStatus, BrowserTestResult } from "./shared.ts";

export function activate(ctx: PluginFrontendContext) {
	const statusListeners = new Set<(status: BrowserPathStatus) => void>();

	const notifyStatus = (status: BrowserPathStatus) => {
		for (const listener of statusListeners) listener(status);
	};

	ctx.onNotification((event) => {
		if (event.topic === "status" && event.data && typeof event.data === "object" && "settings" in event.data && "detected" in event.data) {
			notifyStatus(event.data as BrowserPathStatus);
		}
	});

	ctx.onResync(() => {
		void ctx.call<BrowserPathStatus>("getStatus").then(notifyStatus).catch(() => {});
	});

	ctx.registerSettings((container, signal) => mountSettingsView(container, signal, {
		ui: ctx.ui,
		async getStatus() {
			const s = await ctx.call<BrowserPathStatus>("getStatus");
			notifyStatus(s);
			return s;
		},
		async saveSettings(patch: Partial<BrowserPathSettings>) {
			const s = await ctx.call<BrowserPathStatus>("saveSettings", patch);
			notifyStatus(s);
			return s;
		},
		async rescan() {
			const s = await ctx.call<BrowserPathStatus>("rescan");
			notifyStatus(s);
			return s;
		},
		testBrowser: () => ctx.call<BrowserTestResult>("testBrowser"),
		subscribeStatus(listener) {
			statusListeners.add(listener);
			return () => { statusListeners.delete(listener); };
		},
	}));

	ctx.cleanup(() => {
		statusListeners.clear();
	});
}
