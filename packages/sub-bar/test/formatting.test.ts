import test from "node:test";
import assert from "node:assert/strict";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { formatUsageStatus, formatUsageStatusWithWidth, formatUsageWindowParts } from "../src/formatting.js";
import { shouldShowWindow } from "../src/providers/windows.js";
import { getDefaultSettings } from "../src/settings-types.js";
import type { UsageSnapshot } from "../src/types.js";

const theme = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
} as unknown as Theme;

function buildUsage(): UsageSnapshot {
	return {
		provider: "codex",
		displayName: "Codex Plan",
		windows: [
			{
				label: "5h",
				usedPercent: 3,
				resetDescription: "4h",
				resetAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
			},
			{
				label: "Week",
				usedPercent: 7,
				resetDescription: "6d",
				resetAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
			},
		],
	};
}

function buildUsageWithStatus(
	indicator: NonNullable<UsageSnapshot["status"]>["indicator"],
	description?: string
): UsageSnapshot {
	return {
		...buildUsage(),
		status: {
			indicator,
			description,
		},
	};
}

test("ordinary usage windows render for gpt-5.6-luna without a token-matching crash", () => {
	const output = formatUsageStatusWithWidth(theme, buildUsage(), 80, "gpt-5.6-luna", getDefaultSettings());
	assert.ok(output);
	assert.match(output, /5h/);
	assert.match(output, /Week/);
});

test("fill width with contained vertical bars does not overflow", () => {
	const settings = getDefaultSettings();
	settings.display.barType = "vertical";
	settings.display.barWidth = "fill";
	settings.display.containBar = true;

	const output = formatUsageStatusWithWidth(theme, buildUsage(), 80, undefined, settings);
	assert.ok(output);
	assert.ok(visibleWidth(output) <= 80);
});

test("fill width with contained horizontal bars does not overflow", () => {
	const settings = getDefaultSettings();
	settings.display.barType = "horizontal-bar";
	settings.display.barWidth = "fill";
	settings.display.containBar = true;

	const output = formatUsageStatusWithWidth(theme, buildUsage(), 80, undefined, settings);
	assert.ok(output);
	assert.ok(visibleWidth(output) <= 80);
});

test("bar width 1 contained vertical bars stay compact", () => {
	const settings = getDefaultSettings();
	settings.display.barType = "vertical";
	settings.display.barWidth = 1;
	settings.display.containBar = true;

	const output = formatUsageStatus(theme, buildUsage(), undefined, settings);
	assert.ok(output);
	assert.match(output, /▕▁▏/);
});

test("status indicator layout includes icon text provider colon", () => {
	const settings = getDefaultSettings();
	settings.display.statusIndicatorMode = "icon+text";
	settings.display.statusIconPack = "minimal";
	settings.display.statusDismissOk = false;
	settings.display.providerLabelColon = true;

	const output = formatUsageStatus(
		theme,
		buildUsageWithStatus("major", "Outage"),
		undefined,
		settings,
	);
	assert.ok(output);
	assert.ok(output.startsWith("⚠ Outage Codex:"));
});

test("status/provider divider renders only when status is present", () => {
	const settings = getDefaultSettings();
	settings.display.statusIndicatorMode = "icon+text";
	settings.display.statusIconPack = "minimal";
	settings.display.statusDismissOk = false;
	settings.display.statusProviderDivider = true;
	settings.display.dividerCharacter = "│";

	const output = formatUsageStatus(
		theme,
		buildUsageWithStatus("major", "Outage"),
		undefined,
		settings,
	);
	assert.ok(output.includes("│"));
});

test("custom status icon pack uses provided characters", () => {
	const settings = getDefaultSettings();
	settings.display.statusIndicatorMode = "icon";
	settings.display.statusIconPack = "custom";
	settings.display.statusIconCustom = "o!x?";
	settings.display.statusDismissOk = false;

	const output = formatUsageStatus(
		theme,
		buildUsageWithStatus("major"),
		undefined,
		settings,
	);
	assert.ok(output.includes("x"));
});

test("status dismiss ok hides operational text", () => {
	const settings = getDefaultSettings();
	settings.display.statusIndicatorMode = "icon+text";
	settings.display.statusIconPack = "emoji";
	settings.display.statusDismissOk = true;

	const output = formatUsageStatus(
		theme,
		buildUsageWithStatus("none", "All Systems Operational"),
		undefined,
		settings,
	);
	assert.ok(output);
	assert.ok(!output.includes("Operational"));
	assert.ok(!output.includes("✅"));
});

test("unknown status shows label in text mode", () => {
	const settings = getDefaultSettings();
	settings.display.statusIndicatorMode = "text";
	settings.display.statusIconPack = "emoji";
	settings.display.statusDismissOk = false;

	const output = formatUsageStatus(
		theme,
		buildUsageWithStatus("unknown"),
		undefined,
		settings,
	);
	assert.ok(!output.includes("❓"));
	assert.ok(output.includes("Status Unknown"));
});

for (const [ageMs, expected] of [
	[0, "Last upd.: just now"],
	[999, "Last upd.: just now"],
	[1000, "Last upd.: 1s ago"],
	// A provider timestamp slightly ahead of the local clock (clock adjustment)
	// must still read as current, not as an already elapsed second.
	[-1, "Last upd.: just now"],
	[-999, "Last upd.: just now"],
	[-1000, "Last upd.: just now"],
	[-1500, "Last upd.: just now"],
	[-(5 * 60 * 1000), "Last upd.: just now"],
	[5 * 60 * 1000, "Last upd.: 5m ago"],
	[undefined, "Fetch failed"],
] as const) {
	test(`fetch error shows ${expected} in status text (age: ${ageMs ?? "missing"})`, ({ mock }) => {
		mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
		const settings = getDefaultSettings();
		settings.display.statusIndicatorMode = "text";

		const usage = buildUsage();
		usage.error = { code: "FETCH_FAILED", message: "Fetch failed" };
		if (ageMs !== undefined) usage.lastSuccessAt = Date.now() - ageMs;
		usage.status = { indicator: "minor", description: "Provider incident" };

		const output = formatUsageStatus(theme, usage, undefined, settings);
		assert.ok(output);
		assert.ok(output.includes(expected), output);
		assert.ok(!output.includes("(Fetch failed)"));
		assert.ok(!output.includes("Provider incident"));
		assert.ok(output.includes("5h"));
	});
}

test("background base text color uses theme background ansi", () => {
	const settings = getDefaultSettings();
	settings.display.baseTextColor = "selectedBg";

	const bgTheme = {
		fg: (_color: string, text: string) => text,
		bold: (text: string) => text,
		getBgAnsi: (_color: string) => "\x1b[48;5;120m",
	} as unknown as Theme;

	const output = formatUsageStatus(bgTheme, buildUsage(), undefined, settings);
	assert.ok(output);
	assert.ok(output.includes("\x1b[38;5;120m"));
	assert.ok(output.includes("\x1b[39m"));
});

test("reset timer placement works without titles or usage labels", () => {
	const settings = getDefaultSettings();
	settings.display.showWindowTitle = false;
	settings.display.showUsageLabels = false;
	settings.display.barStyle = "percentage";

	const usage = buildUsage();
	const window = usage.windows[0];

	const cases: Array<{ position: "off" | "front" | "back" | "integrated"; label: boolean; reset: boolean }> = [
		{ position: "front", label: true, reset: false },
		{ position: "back", label: false, reset: true },
		{ position: "integrated", label: true, reset: false },
		{ position: "off", label: false, reset: false },
	];

	for (const entry of cases) {
		settings.display.resetTimePosition = entry.position;
		const parts = formatUsageWindowParts(theme, window, false, settings, usage);
		assert.equal(parts.label.includes("5h"), false);
		assert.equal(parts.pct.includes("used"), false);
		if (entry.label) {
			assert.ok(parts.label.includes("4h"));
		} else {
			assert.equal(parts.label, "");
		}
		if (entry.reset) {
			assert.ok(parts.reset.includes("4h"));
		} else {
			assert.equal(parts.reset, "");
		}
	}
});

test("opencode monthly window hides when showMonth is off", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "opencode",
		displayName: "OpenCode",
		windows: [
			{ label: "5h", usedPercent: 10 },
			{ label: "Week", usedPercent: 20 },
			{ label: "Month", usedPercent: 30 },
		],
	};

	assert.ok(shouldShowWindow(usage, usage.windows[2], settings));

	settings.providers.opencode.windows.showMonth = false;
	assert.equal(shouldShowWindow(usage, usage.windows[2], settings), false);
	assert.ok(shouldShowWindow(usage, usage.windows[0], settings));
	assert.ok(shouldShowWindow(usage, usage.windows[1], settings));
});

test("extras render even when usage windows are hidden", () => {
	const settings = getDefaultSettings();
	settings.providers.anthropic.windows.show5h = false;
	settings.providers.anthropic.windows.show7d = false;
	settings.providers.anthropic.windows.showExtra = true;

	const usage: UsageSnapshot = {
		provider: "anthropic",
		displayName: "Anthropic (Claude)",
		windows: [
			{ label: "5h", usedPercent: 10 },
			{ label: "Week", usedPercent: 20 },
		],
		extraUsageEnabled: false,
	};

	const output = formatUsageStatus(theme, usage, undefined, settings);
	assert.ok(output);
	assert.ok(output.includes("Extra [off]"));
	assert.ok(!output.includes("5h"));
	assert.ok(!output.includes("Week"));
});

test("percentage labels clamp to bounds", () => {
	const settings = getDefaultSettings();
	settings.display.barStyle = "percentage";
	settings.display.showUsageLabels = false;

	const usage = buildUsage();
	const highWindow = { ...usage.windows[0], usedPercent: 150 };
	const highParts = formatUsageWindowParts(theme, highWindow, false, settings, usage);
	assert.ok(highParts.pct.includes("100%"));

	const lowWindow = { ...usage.windows[0], usedPercent: -20 };
	const lowParts = formatUsageWindowParts(theme, lowWindow, false, settings, usage);
	assert.ok(lowParts.pct.includes("0%"));
});

test("emoji bar characters respect narrow widths", () => {
	const settings = getDefaultSettings();
	settings.display.barType = "horizontal-bar";
	settings.display.barStyle = "bar";
	settings.display.barWidth = 1;
	settings.display.barCharacter = "🚀";

	const usage = buildUsage();
	const parts = formatUsageWindowParts(theme, usage.windows[0], false, settings, usage);
	assert.equal(visibleWidth(parts.bar), 1);
});

test("percentage style ignores containBar caps", () => {
	const settings = getDefaultSettings();
	settings.display.barStyle = "percentage";
	settings.display.containBar = true;

	const usage = buildUsage();
	const parts = formatUsageWindowParts(theme, usage.windows[0], false, settings, usage);
	assert.equal(parts.bar, "");
});

test("divider fill and label gap fill stay within width", () => {
	const settings = getDefaultSettings();
	settings.display.dividerBlanks = "fill";
	settings.display.barWidth = 6;

	const output = formatUsageStatusWithWidth(theme, buildUsage(), 60, undefined, settings, { labelGapFill: true });
	assert.ok(output);
	assert.ok(visibleWidth(output) <= 60);
});

test("narrow widths truncate without errors", () => {
	const settings = getDefaultSettings();
	settings.display.barWidth = 6;

	const output = formatUsageStatusWithWidth(theme, buildUsage(), 10, undefined, settings, { labelGapFill: true });
	assert.ok(output);
	assert.ok(visibleWidth(output) <= 10);
});

test("fill bars with extras stay within width", () => {
	const settings = getDefaultSettings();
	settings.display.barWidth = "fill";
	settings.display.containBar = true;
	settings.display.dividerBlanks = "fill";
	settings.providers.copilot.showMultiplier = true;
	settings.providers.copilot.showRequestsLeft = true;

	const usage: UsageSnapshot = {
		provider: "copilot",
		displayName: "GitHub Copilot",
		windows: [{ label: "Month", usedPercent: 12 }],
		requestsRemaining: 120,
		requestsEntitlement: 200,
	};

	const output = formatUsageStatusWithWidth(theme, usage, 140, "GPT-4o", settings, { labelGapFill: true });
	assert.ok(output);
	assert.ok(output.includes("Model multiplier"));
	assert.ok(visibleWidth(output) <= 140);
});


function buildUncappedOpenRouterUsage(): UsageSnapshot {
	return {
		provider: "openrouter",
		displayName: "OpenRouter",
		windows: [],
		keyUsage: 4.2,
		keyLimit: null,
		creditUnavailable: true,
	};
}

test("extras-only snapshots still render without any window", () => {
	const settings = getDefaultSettings();

	const output = formatUsageStatus(theme, buildUncappedOpenRouterUsage(), undefined, settings);
	assert.ok(output);
	assert.ok(output.includes("Key spend: $4.20"));
	assert.ok(output.includes("Key cap: none"));
	assert.ok(output.includes("Account credit: unavailable"));
});

test("extras-only snapshots render within a fixed width", () => {
	const settings = getDefaultSettings();

	const output = formatUsageStatusWithWidth(theme, buildUncappedOpenRouterUsage(), 90, undefined, settings, {
		labelGapFill: true,
	});
	assert.ok(output);
	assert.ok(output.includes("Key spend: $4.20"));
	assert.ok(visibleWidth(output) <= 90);
});

test("extras-only snapshots truncate instead of overflowing narrow widths", () => {
	const settings = getDefaultSettings();

	const output = formatUsageStatusWithWidth(theme, buildUncappedOpenRouterUsage(), 12, undefined, settings);
	assert.ok(output !== undefined);
	assert.ok(visibleWidth(output) <= 12);
});

test("snapshots with neither windows nor extras still show the error", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "openrouter",
		displayName: "OpenRouter",
		windows: [],
		error: { code: "NO_CREDENTIALS", message: "No credentials found" },
	};

	const output = formatUsageStatus(theme, usage, undefined, settings);
	assert.ok(output);
	assert.ok(output.includes("No creds"));
});

test("extras never hide the error on a window-less failed snapshot", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "copilot",
		displayName: "GitHub Copilot",
		windows: [],
		error: { code: "NO_CREDENTIALS", message: "No credentials found" },
	};

	// Copilot builds a multiplier extra purely from the active model, so an
	// error snapshot must not be turned into an extras-only line.
	const output = formatUsageStatus(theme, usage, "GPT-5", settings);
	assert.ok(output);
	assert.ok(output.includes("No creds"));
	assert.ok(!output.includes("Model multiplier"));
});

test("a capped key and the account wallet render as separate windows", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "openrouter",
		displayName: "OpenRouter",
		windows: [
			{ label: "Key limit", usedPercent: 75 },
			{ label: "Credits", usedPercent: 36 },
		],
		keyLimit: 10,
		keyRemaining: 2.5,
		keyUsage: 7.5,
		creditTotal: 20,
		creditUsage: 7.25,
		creditRemaining: 12.75,
	};

	const output = formatUsageStatus(theme, usage, undefined, settings);
	assert.ok(output);
	assert.ok(output.includes("Key limit"));
	assert.ok(output.includes("75% used"));
	assert.ok(output.includes("Credits"));
	assert.ok(output.includes("36% used"));
	assert.ok(output.includes("Key cap: $10.00"));
	assert.ok(output.includes("Account credit: $12.75 left"));
});

test("codex shows model-specific usage for GPT-5.3-Codex-Spark", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "codex",
		displayName: "Codex Plan",
		windows: [
			{ label: "5h", usedPercent: 12 },
			{ label: "GPT-5.3-Codex-Spark 5h", usedPercent: 3 },
			{ label: "GPT-5.3-Codex-Spark Week", usedPercent: 4 },
		],
	};

	assert.equal(shouldShowWindow(usage, usage.windows[1], settings, { id: "gpt-5.3-codex-spark" }), true);
	assert.equal(shouldShowWindow(usage, usage.windows[0], settings, { id: "gpt-5.3-codex-spark" }), false);

	assert.equal(shouldShowWindow(usage, usage.windows[1], settings, { id: "gpt-4o" }), false);
	assert.equal(shouldShowWindow(usage, usage.windows[0], settings, { id: "gpt-4o" }), true);
	assert.equal(shouldShowWindow(usage, usage.windows[2], settings, { id: "gpt-4o" }), false);
});

test("codex spark usage window labels hide model prefix", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "codex",
		displayName: "Codex Plan",
		windows: [
			{ label: "GPT-5.3-Codex-Spark 5h", usedPercent: 3 },
			{ label: "GPT-5.3-Codex-Spark Week", usedPercent: 4 },
		],
	};

	const output = formatUsageStatus(theme, usage, "gpt-5.3-codex-spark", settings);
	assert.equal(output?.includes("GPT-5.3-Codex-Spark"), false);
	assert.equal(output?.includes("5h"), true);
	assert.equal(output?.includes("Week"), true);

	const nearMatch = formatUsageWindowParts(
		theme,
		usage.windows[0],
		false,
		settings,
		usage,
		undefined,
		"gpt-5.3-codex-sparkish",
	);
	assert.equal(nearMatch.label.includes("GPT-5.3-Codex-Spark"), true);
});

test("codex spark provider label uses Codex (Spark)", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "codex",
		displayName: "Codex Plan",
		windows: [{ label: "5h", usedPercent: 3 }],
	};

	const output = formatUsageStatus(theme, usage, "gpt-5.3-codex-spark", settings);
	assert.equal(output?.includes("Codex (Spark)"), true);
	assert.equal(output?.includes("Codex Plan"), false);
});

test("cursor usage windows use clear display labels", () => {
	const settings = getDefaultSettings();
	const usage: UsageSnapshot = {
		provider: "cursor",
		displayName: "Cursor",
		windows: [
			{ label: "Models", usedPercent: 3 },
			{ label: "Other", usedPercent: 0 },
			{ label: "Personal", usedPercent: 10 },
		],
	};

	const labels = usage.windows.map((window) =>
		formatUsageWindowParts(theme, window, false, settings, usage).label,
	);
	assert.deepEqual(labels, ["Auto Models", "API Models", "Personal Usage"]);
});

test("context bar appears as leftmost element when enabled", () => {
	const settings = getDefaultSettings();
	settings.display.showContextBar = true;
	settings.display.barWidth = 6;

	const contextInfo = { tokens: 50000, contextWindow: 200000, percent: 25 };
	const output = formatUsageStatus(theme, buildUsage(), undefined, settings, contextInfo);
	assert.ok(output);
	assert.ok(output.includes("Ctx"));
	assert.ok(output.includes("25%"));
});

test("context bar is hidden when showContextBar is false", () => {
	const settings = getDefaultSettings();
	settings.display.showContextBar = false;
	settings.display.barWidth = 6;

	const contextInfo = { tokens: 50000, contextWindow: 200000, percent: 25 };
	const output = formatUsageStatus(theme, buildUsage(), undefined, settings, contextInfo);
	assert.ok(output);
	assert.ok(!output.includes("Ctx"));
});

test("context bar with fill width stays within bounds", () => {
	const settings = getDefaultSettings();
	settings.display.showContextBar = true;
	settings.display.barWidth = "fill";
	settings.display.containBar = true;

	const contextInfo = { tokens: 100000, contextWindow: 200000, percent: 50 };
	const output = formatUsageStatusWithWidth(
		theme,
		buildUsage(),
		100,
		undefined,
		settings,
		{ labelGapFill: true },
		contextInfo
	);
	assert.ok(output);
	assert.ok(output.includes("Ctx"));
	assert.ok(visibleWidth(output) <= 100);
});

test("context bar not shown when contextWindow is 0", () => {
	const settings = getDefaultSettings();
	settings.display.showContextBar = true;
	settings.display.barWidth = 6;

	const contextInfo = { tokens: 0, contextWindow: 0, percent: 0 };
	const output = formatUsageStatus(theme, buildUsage(), undefined, settings, contextInfo);
	assert.ok(output);
	assert.ok(!output.includes("Ctx"));

});

test("narrow widths keep percent with top priority", () => {
	const settings = getDefaultSettings();
	settings.display.barWidth = 6;
	const usage = buildUsage();
	for (const width of [30, 20, 15, 12, 10, 8, 6, 4, 2]) {
		const output = formatUsageStatusWithWidth(theme, usage, width, undefined, settings);
		assert.ok(output !== undefined, `width ${width} must return a line`);
		assert.ok(visibleWidth(output) <= width, `width ${width} overflows: ${JSON.stringify(output)}`);
		assert.ok(output.includes("%"), `width ${width} must keep percent: ${JSON.stringify(output)}`);
	}
});

test("narrow widths hide when even percent cannot fit", () => {
	const settings = getDefaultSettings();
	settings.display.barWidth = 6;
	const output = formatUsageStatusWithWidth(theme, buildUsage(), 1, undefined, settings);
	assert.ok(output !== undefined);
	assert.ok(visibleWidth(output) <= 1, `must fit width 1: ${JSON.stringify(output)}`);
});
