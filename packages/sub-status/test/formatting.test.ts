import test from "node:test";
import assert from "node:assert/strict";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { ProviderStatus, UsageSnapshot } from "@eiei114/pi-sub-shared";
import { formatCompactStatus, formatCompactStatusWithWidth } from "../src/format.js";

function buildUsage(overrides?: Partial<UsageSnapshot>): UsageSnapshot {
	return {
		provider: "anthropic",
		displayName: "Anthropic (Claude)",
		windows: [
			{ label: "5h", usedPercent: 3, resetDescription: "3h4m" },
			{ label: "Week", usedPercent: 7, resetDescription: "6d11h" },
			{ label: "Extra", usedPercent: 11, resetDescription: "Tomorrow" },
		],
		...overrides,
	};
}

function withStatus(indicator: ProviderStatus["indicator"]): UsageSnapshot {
	return buildUsage({ status: { indicator } });
}

test("formats the first two windows using reset descriptions when available", () => {
	assert.equal(formatCompactStatus(buildUsage()), "3h4m 3% · 6d11h 7%");
});

test("falls back to the window label when reset description is missing", () => {
	const usage = buildUsage({
		windows: [
			{ label: "5h", usedPercent: 3, resetDescription: "3h4m" },
			{ label: "Week", usedPercent: 7 },
		],
	});

	assert.equal(formatCompactStatus(usage), "3h4m 3% · Week 7%");
});

test("formats a single window without provider label noise", () => {
	const usage = buildUsage({ windows: [{ label: "Month", usedPercent: 42 }] });

	assert.equal(formatCompactStatus(usage), "Month 42%");
});

test("formats rounded percent after reset descriptions", () => {
	const usage = buildUsage({ windows: [{ label: "Month", usedPercent: 42.6, resetDescription: "2d" }] });

	assert.equal(formatCompactStatus(usage), "2d 43%");
});

test("appends stale suffix text for fallback data", () => {
	const usage = buildUsage({
		error: { code: "FETCH_FAILED", message: "Fetch failed" },
		lastSuccessAt: Date.now() - 60_000,
	});

	assert.equal(formatCompactStatus(usage), "3h4m 3% · 6d11h 7% · stale");
});

test("maps minor incidents to degraded suffix text", () => {
	assert.equal(formatCompactStatus(withStatus("minor")), "3h4m 3% · 6d11h 7% · degraded");
});

test("maps major incidents to outage suffix text", () => {
	assert.equal(formatCompactStatus(withStatus("major")), "3h4m 3% · 6d11h 7% · outage");
});

test("maps critical incidents to outage suffix text", () => {
	assert.equal(formatCompactStatus(withStatus("critical")), "3h4m 3% · 6d11h 7% · outage");
});

test("maps maintenance incidents to maintenance suffix text", () => {
	assert.equal(formatCompactStatus(withStatus("maintenance")), "3h4m 3% · 6d11h 7% · maintenance");
});

test("maps unknown incidents to unknown suffix text", () => {
	assert.equal(formatCompactStatus(withStatus("unknown")), "3h4m 3% · 6d11h 7% · unknown");
});

test("does not append noise for operational status", () => {
	assert.equal(formatCompactStatus(withStatus("none")), "3h4m 3% · 6d11h 7%");
});

test("stale fallback suppresses synthetic incident text", () => {
	const usage = buildUsage({
		status: { indicator: "minor", description: "5m ago" },
		error: { code: "FETCH_FAILED", message: "Fetch failed" },
		lastSuccessAt: Date.now() - 60_000,
	});

	assert.equal(formatCompactStatus(usage), "3h4m 3% · 6d11h 7% · stale");
});

test("formats combined stale and real incident suffixes when both are present", () => {
	const usage = buildUsage({
		status: { indicator: "maintenance" },
		error: { code: "HTTP_ERROR", message: "HTTP 500", httpStatus: 500 },
		lastSuccessAt: Date.now() - 60_000,
	});

	assert.equal(formatCompactStatus(usage), "3h4m 3% · 6d11h 7% · stale · maintenance");
});

test("returns undefined for missing usage", () => {
	assert.equal(formatCompactStatus(undefined), undefined);
});

test("returns undefined for usage with no windows", () => {
	assert.equal(formatCompactStatus(buildUsage({ windows: [] })), undefined);
});

test("width-aware compact status keeps full text when it fits", () => {
	assert.equal(formatCompactStatusWithWidth(buildUsage(), 80), "3h4m 3% · 6d11h 7%");
});

for (const { name, values, full, both, first } of [
	{ name: "negative first", values: [-12.4, 127.6], full: "Short 0% · Long 100%", both: "0% 100%", first: "0%" },
	{ name: "over 100 first", values: [127.6, -12.4], full: "Short 100% · Long 0%", both: "100% 0%", first: "100%" },
	{ name: "in-range rounding", values: [42.6, 42.4], full: "Short 43% · Long 42%", both: "43% 42%", first: "43%" },
]) {
	test(`width-aware compact status formats percentages in each layout: ${name}`, () => {
		const usage = buildUsage({
			windows: [
				{ label: "Short", usedPercent: values[0] },
				{ label: "Long", usedPercent: values[1] },
			],
		});

		assert.equal(formatCompactStatusWithWidth(usage, 20), full);
		// Exact ASCII outputs also enforce the width budget and rule out partial percentages.
		assert.equal(formatCompactStatusWithWidth(usage, 7), both);
		assert.equal(formatCompactStatusWithWidth(usage, 4), first);
	});
}

test("width-aware compact status keeps percent with top priority on narrow widths", () => {
	const usage = buildUsage();
	for (const width of [20, 15, 10, 8, 6, 5, 4, 2]) {
		const output = formatCompactStatusWithWidth(usage, width);
		assert.ok(output !== undefined, `width ${width} must return a line`);
		assert.ok(Array.from(output).length <= width, `width ${width} overflows: ${JSON.stringify(output)}`);
		assert.ok(visibleWidth(output) <= width, `width ${width} overflows in columns: ${JSON.stringify(output)}`);
		assert.ok(output.includes("%"), `width ${width} must keep percent: ${JSON.stringify(output)}`);
	}
});

test("width-aware compact status hides when even percent cannot fit", () => {
	assert.equal(formatCompactStatusWithWidth(buildUsage(), 1), "");
});

test("width-aware compact status degrades a full-width CJK label that fits in code points but not columns", () => {
	const usage = buildUsage({ windows: [{ label: "週間枠", usedPercent: 3 }] });
	const full = formatCompactStatus(usage);
	assert.equal(full, "週間枠 3%");
	// 6 code points would fit in 7, but the terminal renders 9 columns.
	assert.ok(Array.from(full).length <= 7);
	assert.equal(visibleWidth(full), 9);
	assert.equal(formatCompactStatusWithWidth(usage, 7), "3%");
	assert.equal(formatCompactStatusWithWidth(usage, 9), full);
});

test("width-aware compact status keeps a combining-mark label that fits in columns but not code points", () => {
	const label = "e\u0301e\u0301e\u0301";
	const usage = buildUsage({ windows: [{ label, usedPercent: 3 }] });
	const full = formatCompactStatus(usage);
	assert.equal(full, `${label} 3%`);
	// 9 code points overflow a width of 6, but the terminal renders 6 columns.
	assert.ok(Array.from(full).length > 6);
	assert.equal(visibleWidth(full), 6);
	assert.equal(formatCompactStatusWithWidth(usage, 6), full);
});

test("width-aware compact status counts a ZWJ emoji sequence as one grapheme cluster", () => {
	const usage = buildUsage({ windows: [{ label: "👨‍👩‍👧", usedPercent: 3 }] });
	const full = formatCompactStatus(usage);
	assert.equal(full, "👨‍👩‍👧 3%");
	assert.equal(visibleWidth(full), 5);
	assert.equal(formatCompactStatusWithWidth(usage, 5), full);
	assert.equal(formatCompactStatusWithWidth(usage, 4), "3%");
});

test("width-aware compact status ASCII expectations are unchanged at their current widths", () => {
	assert.equal(formatCompactStatusWithWidth(buildUsage(), 80), "3h4m 3% · 6d11h 7%");
	const clamped = buildUsage({
		windows: [
			{ label: "Short", usedPercent: -12.4 },
			{ label: "Long", usedPercent: 127.6 },
		],
	});
	assert.equal(formatCompactStatusWithWidth(clamped, 7), "0% 100%");
	assert.equal(formatCompactStatusWithWidth(clamped, 4), "0%");
});
