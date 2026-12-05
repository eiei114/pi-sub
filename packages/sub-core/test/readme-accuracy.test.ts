import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDERS, PROVIDER_DISPLAY_NAMES } from "@eiei114/pi-sub-shared";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const readmePath = path.join(repoRoot, "README.md");
const subBarReadmePath = path.join(repoRoot, "packages", "sub-bar", "README.md");
const packagesDir = path.join(repoRoot, "packages");

function workspacePackageNames(): string[] {
	return fs
		.readdirSync(packagesDir)
		.map((dir) => path.join(packagesDir, dir, "package.json"))
		.filter((pkgJsonPath) => fs.existsSync(pkgJsonPath))
		.map((pkgJsonPath) => JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).name as string)
		.sort();
}

function packagesWithTestScript(): string[] {
	return fs
		.readdirSync(packagesDir)
		.map((dir) => path.join(packagesDir, dir, "package.json"))
		.filter((pkgJsonPath) => fs.existsSync(pkgJsonPath))
		.map((pkgJsonPath) => JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as {
			name: string;
			scripts?: Record<string, string>;
		})
		.filter(({ scripts }) => Boolean(scripts?.test))
		.map(({ name }) => name)
		.sort();
}

test("README lists workspace-specific check and test commands for every package", () => {
	const readme = fs.readFileSync(readmePath, "utf8");

	for (const name of workspacePackageNames()) {
		assert.match(
			readme,
			new RegExp(`npm run check -w ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
			`README should document check command for ${name}`,
		);
	}

	for (const name of packagesWithTestScript()) {
		assert.match(
			readme,
			new RegExp(`npm run test -w ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
			`README should document test command for ${name}`,
		);
	}
});

test("README common test blurb mentions every package with a test script", () => {
	const readme = fs.readFileSync(readmePath, "utf8");
	const testBlurb = readme.match(/npm run test` — run workspace tests \(([^)]+)\)/);

	assert.ok(testBlurb, "README should describe npm run test with a package list");
	const mentioned = testBlurb[1]
		.split("+")
		.map((part) => part.trim())
		.filter(Boolean);

	for (const pkgDir of fs.readdirSync(packagesDir)) {
		const pkgJsonPath = path.join(packagesDir, pkgDir, "package.json");
		if (!fs.existsSync(pkgJsonPath)) {
			continue;
		}

		const { scripts } = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as {
			scripts?: Record<string, string>;
		};

		if (scripts?.test) {
			assert.ok(
				mentioned.includes(pkgDir),
				`README test blurb should mention ${pkgDir}`,
			);
		}
	}
});

test("README lists watch-mode commands for packages that expose them", () => {
	const readme = fs.readFileSync(readmePath, "utf8");

	for (const pkgDir of fs.readdirSync(packagesDir)) {
		const pkgJsonPath = path.join(packagesDir, pkgDir, "package.json");
		if (!fs.existsSync(pkgJsonPath)) {
			continue;
		}

		const { name, scripts } = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")) as {
			name: string;
			scripts?: Record<string, string>;
		};

		if (scripts?.["check:watch"]) {
			assert.match(
				readme,
				new RegExp(`npm run check:watch -w ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
				`README should document check:watch for ${name}`,
			);
		}

		if (scripts?.["test:watch"]) {
			assert.match(
				readme,
				new RegExp(`npm run test:watch -w ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
				`README should document test:watch for ${name}`,
			);
		}
	}
});

/** First-column cell of every markdown table row inside a README section. */
function tableProviderColumn(readme: string, heading: string): string[] {
	const escapedHeading = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = new RegExp(`^#{2,6}\\s+${escapedHeading}\\s*$`, "m").exec(readme);
	assert.ok(match, `sub-bar README should have a "${heading}" section`);

	const afterHeading = readme.slice(match.index + match[0].length);
	const nextHeading = /^#{1,6}\s/m.exec(afterHeading);
	const section = nextHeading ? afterHeading.slice(0, nextHeading.index) : afterHeading;

	return section
		.split("\n")
		.filter((line) => line.trimStart().startsWith("|"))
		.map((line) => line.split("|")[1]?.trim() ?? "")
		.filter((cell) => cell.length > 0 && !/^[-:\s]+$/.test(cell));
}

test("sub-bar README provider tables list every registered provider", () => {
	const readme = fs.readFileSync(subBarReadmePath, "utf8");

	for (const heading of ["Supported Providers", "Provider Feature Matrix"]) {
		const listed = tableProviderColumn(readme, heading);

		for (const provider of PROVIDERS) {
			const displayName = PROVIDER_DISPLAY_NAMES[provider];
			assert.ok(
				listed.includes(displayName),
				`sub-bar README "${heading}" should list ${provider} as "${displayName}"`,
			);
		}
	}
});
