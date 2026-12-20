/** Plugin Settings page for Browser Path Manager (100% native ctx.ui controls). */
import type { PluginBadgeProps, PluginSelectOption, PluginUi } from "learnharness-plugin-api";
import type { BrowserPathSettings, BrowserPathStatus, BrowserTestResult } from "./shared.ts";

const PLUGIN_VERSION = "0.3.1";
const TESTED_LEARNHARNESS_BUILD = "LearnHarness v0.9.3 (721c1c04)";
const DETECTED_PREFIX = "detected:";

export interface SettingsViewDeps {
	ui: PluginUi;
	getStatus: () => Promise<BrowserPathStatus>;
	saveSettings: (patch: Partial<BrowserPathSettings>) => Promise<BrowserPathStatus>;
	rescan: () => Promise<BrowserPathStatus>;
	testBrowser: () => Promise<BrowserTestResult>;
	subscribeStatus: (listener: (status: BrowserPathStatus) => void) => () => void;
}

export function mountSettingsView(container: HTMLElement, signal: AbortSignal, deps: SettingsViewDeps): () => void {
	const { ui } = deps;
	let status: BrowserPathStatus | null = null;
	let busy = false;
	let testing = false;
	let errorText: string | null = null;
	let testResult: BrowserTestResult | null = null;
	let customDraft = "";
	let customDirty = false;

	const root = document.createElement("div");
	root.className = "lh-bpm-settings";
	container.appendChild(root);

	// ─── Plain-English intro ───
	const intro = document.createElement("p");
	intro.className = "lh-bpm-intro";
	intro.textContent = "LearnHarness uses a Chromium browser behind the scenes to test interactive demos before showing them to you. If you use Brave, Vivaldi, Edge, or another Chromium browser instead of Google Chrome, this plugin automatically sets CHROME_PATH for you — no startup script edits needed.";

	// ─── Row 1: Active status ───
	const statusRow = document.createElement("div");
	statusRow.className = "lh-bpm-row";
	const statusLabelWrap = document.createElement("div");
	statusLabelWrap.className = "lh-bpm-row-label";
	const statusTitle = document.createElement("span");
	statusTitle.textContent = "Active browser";
	const statusPath = document.createElement("code");
	statusPath.className = "lh-bpm-code";
	statusLabelWrap.append(statusTitle, statusPath);

	const statusControls = document.createElement("div");
	statusControls.className = "lh-bpm-row-controls";
	const badgeSlot = document.createElement("span");
	const testBtnSlot = document.createElement("span");
	const rescanBtnSlot = document.createElement("span");
	statusControls.append(badgeSlot, testBtnSlot, rescanBtnSlot);
	statusRow.append(statusLabelWrap, statusControls);

	// ─── Row 2: Browser selector ───
	const selectRow = document.createElement("div");
	selectRow.className = "lh-bpm-row";
	const selectLabelWrap = document.createElement("div");
	selectLabelWrap.className = "lh-bpm-row-label";
	const selectTitle = document.createElement("span");
	selectTitle.textContent = "Browser";
	const selectHint = document.createElement("span");
	selectHint.className = "lh-bpm-hint";
	selectHint.textContent = "Pick an auto-detected browser or enter a custom executable path";
	selectLabelWrap.append(selectTitle, selectHint);
	const selectSlot = document.createElement("span");
	selectRow.append(selectLabelWrap, selectSlot);

	// ─── Row 3: Custom path (shown when mode === "custom") ───
	const customRow = document.createElement("div");
	customRow.className = "lh-bpm-row lh-bpm-custom-row";
	customRow.hidden = true;
	const customLabelWrap = document.createElement("div");
	customLabelWrap.className = "lh-bpm-row-label";
	const customTitle = document.createElement("span");
	customTitle.textContent = "Executable path";
	const customHint = document.createElement("span");
	customHint.className = "lh-bpm-hint";
	customHint.textContent = "Full path to a Chromium-based browser binary (e.g. /usr/bin/brave-browser)";
	customLabelWrap.append(customTitle, customHint);
	const customControls = document.createElement("div");
	customControls.className = "lh-bpm-row-controls lh-bpm-custom-controls";
	const customInputSlot = document.createElement("div");
	customInputSlot.className = "lh-bpm-input-slot";
	const customSaveSlot = document.createElement("span");
	customControls.append(customInputSlot, customSaveSlot);
	customRow.append(customLabelWrap, customControls);

	// ─── Test feedback & error banners ───
	const testBanner = document.createElement("p");
	testBanner.className = "lh-bpm-test-result";
	testBanner.setAttribute("role", "status");
	testBanner.hidden = true;

	const errorBanner = document.createElement("p");
	errorBanner.className = "lh-bpm-error";
	errorBanner.setAttribute("role", "alert");
	errorBanner.hidden = true;

	// ─── Footnotes ───
	const note = document.createElement("p");
	note.className = "lh-bpm-footnote";
	note.textContent = "Applies immediately when enabled and restores your previous CHROME_PATH if disabled.";

	const versionNote = document.createElement("p");
	versionNote.className = "lh-bpm-footnote";
	versionNote.textContent = `Browser Path Manager v${PLUGIN_VERSION} · Built and verified for ${TESTED_LEARNHARNESS_BUILD}.`;

	root.append(intro, statusRow, selectRow, customRow, testBanner, errorBanner, note, versionNote);

	async function commitSettings(patch: Partial<BrowserPathSettings>) {
		if (busy) return;
		busy = true;
		errorText = null;
		testResult = null;
		render();
		try {
			status = await deps.saveSettings(patch);
			if (patch.customPath !== undefined) {
				customDraft = status.settings.customPath;
				customDirty = false;
			}
		} catch (error) {
			errorText = error instanceof Error ? error.message : "Could not save browser path settings";
		} finally {
			busy = false;
			render();
		}
	}

	const statusBadge = ui.mountBadge(badgeSlot, { text: "Checking…" }, { signal });

	const testBtn = ui.mountButton(
		testBtnSlot,
		{
			label: "Test",
			variant: "outline",
			size: "sm",
			disabled: true,
			title: "Verify the active browser executable responds cleanly",
			async onClick() {
				if (testing || busy || !status?.ready) return;
				testing = true;
				errorText = null;
				testResult = null;
				render();
				try {
					testResult = await deps.testBrowser();
				} catch (error) {
					errorText = error instanceof Error ? error.message : "Browser test failed";
				} finally {
					testing = false;
					render();
				}
			},
		},
		{ signal },
	);

	const rescanBtn = ui.mountButton(
		rescanBtnSlot,
		{
			label: "Rescan",
			variant: "outline",
			size: "sm",
			disabled: true,
			title: "Scan for installed Chromium browsers",
			async onClick() {
				if (busy || testing) return;
				busy = true;
				errorText = null;
				testResult = null;
				render();
				try {
					status = await deps.rescan();
				} catch (error) {
					errorText = error instanceof Error ? error.message : "Could not scan browsers";
				} finally {
					busy = false;
					render();
				}
			},
		},
		{ signal },
	);

	const browserSelect = ui.mountSelect(
		selectSlot,
		{
			label: "Browser",
			value: "auto",
			options: [
				{ value: "auto", label: "Auto-detect (Brave / Chromium)" },
				{ value: "custom", label: "Custom executable path…" },
			],
			disabled: true,
			onChange(nextValue) {
				if (nextValue === "auto") {
					void commitSettings({ mode: "auto" });
				} else if (nextValue === "custom") {
					void commitSettings({ mode: "custom" });
				} else if (nextValue.startsWith(DETECTED_PREFIX)) {
					const chosenPath = nextValue.slice(DETECTED_PREFIX.length);
					void commitSettings({ mode: "detected", selectedPath: chosenPath });
				}
			},
		},
		{ signal },
	);

	const customInput = ui.mountInput(
		customInputSlot,
		{
			label: "Browser executable path",
			type: "text",
			placeholder: "/usr/bin/brave-browser",
			value: "",
			disabled: true,
			onChange(value) {
				customDraft = value;
				customDirty = true;
				render();
			},
		},
		{ signal },
	);

	const customSaveBtn = ui.mountButton(
		customSaveSlot,
		{
			label: "Save",
			variant: "outline",
			size: "sm",
			disabled: true,
			onClick() {
				void commitSettings({ mode: "custom", customPath: customDraft });
			},
		},
		{ signal },
	);

	function buildSelectState(s: BrowserPathStatus): { value: string; options: PluginSelectOption[] } {
		const firstAuto = s.detected[0];
		const autoLabel = firstAuto
			? `Auto-detect (${firstAuto.name})`
			: "Auto-detect (none found)";
		const options: PluginSelectOption[] = [
			{ value: "auto", label: autoLabel },
			...s.detected.map((b) => ({
				value: `${DETECTED_PREFIX}${b.path}`,
				label: `${b.name} — ${b.path}`,
			})),
		];
		if (
			s.settings.mode === "detected"
			&& s.settings.selectedPath
			&& !s.detected.some((b) => b.path === s.settings.selectedPath)
		) {
			options.push({
				value: `${DETECTED_PREFIX}${s.settings.selectedPath}`,
				label: `Missing — ${s.settings.selectedPath}`,
			});
		}
		options.push({ value: "custom", label: "Custom executable path…" });

		let value = "auto";
		if (s.settings.mode === "custom") {
			value = "custom";
		} else if (s.settings.mode === "detected" && s.settings.selectedPath) {
			value = `${DETECTED_PREFIX}${s.settings.selectedPath}`;
		}
		return { value, options };
	}

	function render() {
		if (signal.aborted) return;

		if (!status) {
			statusPath.textContent = "Checking installed browsers…";
			statusBadge.update({ text: "Checking…", color: undefined } satisfies Partial<PluginBadgeProps>);
			testBtn.update({ disabled: true, label: "Test" });
			rescanBtn.update({ disabled: true });
			browserSelect.update({ disabled: true });
			customRow.hidden = true;
			testBanner.hidden = true;
			errorBanner.hidden = !errorText;
			if (errorText) errorBanner.textContent = errorText;
			return;
		}

		const controlsDisabled = busy || testing;
		if (status.ready && status.activePath) {
			statusBadge.update({ text: "Active", color: "#16a34a" });
			statusPath.textContent = status.activeName
				? `${status.activeName} · ${status.activePath}`
				: status.activePath;
		} else {
			statusBadge.update({ text: "Not found", color: "#d97706" });
			statusPath.textContent = status.activePath ?? "No Chromium browser detected";
		}

		testBtn.update({
			label: testing ? "Testing…" : "Test",
			disabled: controlsDisabled || !status.ready,
		});
		rescanBtn.update({
			disabled: controlsDisabled,
		});

		const selectState = buildSelectState(status);
		browserSelect.update({
			value: selectState.value,
			options: selectState.options,
			disabled: controlsDisabled,
		});

		const isCustom = status.settings.mode === "custom";
		customRow.hidden = !isCustom;
		if (!customDirty) {
			customDraft = status.settings.customPath;
		}
		const placeholder = status.platform === "win32"
			? "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"
			: status.platform === "darwin"
				? "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
				: "/usr/bin/brave-browser";
		customHint.textContent = `Full path to a Chromium-based browser binary (e.g. ${placeholder})`;
		customInput.update({
			value: customDraft,
			placeholder,
			disabled: controlsDisabled || !isCustom,
		});
		customSaveBtn.update({
			disabled: controlsDisabled || !isCustom || customDraft.trim() === status.settings.customPath,
		});

		if (testResult) {
			testBanner.hidden = false;
			testBanner.classList.toggle("is-error", !testResult.ok);
			testBanner.textContent = testResult.ok
				? `Verified: ${testResult.version}`
				: `Test failed: ${testResult.error ?? "Unknown error"}`;
		} else {
			testBanner.hidden = true;
		}

		const displayError = errorText ?? status.error;
		if (displayError) {
			errorBanner.textContent = displayError;
			errorBanner.hidden = false;
		} else {
			errorBanner.hidden = true;
		}
	}

	const unsubStatus = deps.subscribeStatus((next) => {
		status = next;
		render();
	});

	render();
	void deps.getStatus().then((initial) => {
		if (signal.aborted) return;
		status = initial;
		render();
	}).catch((error) => {
		if (signal.aborted) return;
		errorText = error instanceof Error ? error.message : "Could not check browser status";
		render();
	});

	return () => {
		statusBadge.dispose();
		testBtn.dispose();
		rescanBtn.dispose();
		browserSelect.dispose();
		customInput.dispose();
		customSaveBtn.dispose();
		unsubStatus();
		root.remove();
	};
}
