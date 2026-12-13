import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createFsStorage, getStorage, setStorage, type StorageAdapter } from "../src/storage.js";
import { tryAcquireFileLock, releaseFileLock } from "../src/storage/lock.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCK_REPORT_PREFIX = "PI_SUB_LOCK_REPORT ";

function createMemoryStorage(): { storage: StorageAdapter; files: Map<string, string> } {
	const files = new Map<string, string>();
	const mtimes = new Map<string, number>();
	const storage: StorageAdapter = {
		readFile: (filePath) => files.get(filePath),
		writeFile: (filePath, contents) => {
			files.set(filePath, contents);
			mtimes.set(filePath, Date.now());
		},
		writeFileExclusive: (filePath, contents) => {
			if (files.has(filePath)) return false;
			files.set(filePath, contents);
			mtimes.set(filePath, Date.now());
			return true;
		},
		exists: (filePath) => files.has(filePath),
		removeFile: (filePath) => {
			files.delete(filePath);
			mtimes.delete(filePath);
		},
		mtimeMs: (filePath) => {
			return mtimes.get(filePath);
		},
		ensureDir: () => {},
	};
	return { storage, files };
}

test("tryAcquireFileLock replaces stale locks with owned tokens", () => {
	const { storage, files } = createMemoryStorage();
	const originalStorage = getStorage();
	setStorage(storage);

	try {
		const lockPath = "/tmp/lock";
		const firstToken = tryAcquireFileLock(lockPath, 10);
		assert.ok(firstToken);
		files.set(lockPath, String(Date.now() - 1000));
		const secondToken = tryAcquireFileLock(lockPath, 10);
		assert.ok(secondToken);
		assert.notEqual(secondToken, firstToken);

		releaseFileLock(lockPath, firstToken ?? undefined);
		assert.equal(files.has(lockPath), true);

		releaseFileLock(lockPath, secondToken ?? undefined);
		assert.equal(files.has(lockPath), false);
	} finally {
		setStorage(originalStorage);
	}
});

test("tryAcquireFileLock treats a fresh unparseable (empty) lock as held", () => {
	const { storage, files } = createMemoryStorage();
	const originalStorage = getStorage();
	setStorage(storage);

	try {
		const lockPath = "/tmp/corrupt-lock";
		// Simulate a crash leftover: file exists but is empty/unparseable.
		files.set(lockPath, "");
		// Fresh unparseable lock (likely a writer mid-create): treated as held.
		assert.equal(tryAcquireFileLock(lockPath, 5000), null);
	} finally {
		setStorage(originalStorage);
	}
});

test("tryAcquireFileLock reclaims an old empty lock and retries acquisition", () => {
	const { storage, files } = createMemoryStorage();
	const originalStorage = getStorage();
	setStorage(storage);

	try {
		const lockPath = "/tmp/old-empty-lock";
		// Empty lock file aged past the stale window: must be reclaimed and re-acquired.
		files.set(lockPath, "");
		const oldMtime = Date.now() - 60_000;
		const wrapped: StorageAdapter = {
			...storage,
			mtimeMs: () => oldMtime,
		};
		setStorage(wrapped);

		const token = tryAcquireFileLock(lockPath, 5000);
		assert.ok(token, "expected the stale empty lock to be reclaimed and re-acquired");
		// The lock file is now owned by our token.
		assert.equal(tryAcquireFileLock(lockPath, 5000), null);
		releaseFileLock(lockPath, token ?? undefined);
		assert.equal(files.has(lockPath), false);
	} finally {
		setStorage(originalStorage);
	}
});

/**
 * Cache locks are shared by every running Pi session, so `cache.ts` releases them with
 * the token it acquired. This pins the cross-process half of that contract: a second
 * process must neither steal a fresh lock nor release one it does not own.
 */
test("releaseFileLock from another process is a no-op and the owner keeps and releases its lock", (t) => {
	const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pi-sub-core-lock-ownership-"));
	t.after(() => fs.rmSync(fixtureDir, { recursive: true, force: true }));
	const lockPath = path.join(fixtureDir, "cache.lock");
	const lockModuleUrl = pathToFileURL(path.join(packageRoot, "src", "storage", "lock.ts")).href;
	const originalStorage = getStorage();
	setStorage(createFsStorage());

	try {
		// Process A (this test process) owns the lock.
		const ownerToken = tryAcquireFileLock(lockPath, 60_000);
		assert.ok(ownerToken, "process A must acquire the lock");
		const ownedRecord = fs.readFileSync(lockPath, "utf-8");

		// Process B: a separate node process with its own pid, attempting a release with
		// a token it generated itself instead of process A's owner token.
		const childScript = `
import { existsSync, readFileSync } from "node:fs";
import { tryAcquireFileLock, releaseFileLock } from ${JSON.stringify(lockModuleUrl)};

const lockPath = ${JSON.stringify(lockPath)};
const acquired = tryAcquireFileLock(lockPath, 60_000);
const foreignToken = \`\${process.pid}-\${Date.now()}-\${Math.random().toString(36).slice(2)}\`;
releaseFileLock(lockPath, foreignToken);
const held = existsSync(lockPath);
console.log(${JSON.stringify(LOCK_REPORT_PREFIX)} + JSON.stringify({
	pid: process.pid,
	acquired,
	foreignToken,
	lockExists: held,
	lockRecord: held ? readFileSync(lockPath, "utf-8") : null,
}));
`;

		const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", childScript], {
			cwd: packageRoot,
			env: { ...process.env, NODE_OPTIONS: "" },
			encoding: "utf8",
			timeout: 20_000,
		});
		assert.equal(result.status, 0, `process B failed (status=${result.status}):\n${result.stderr}\n${result.stdout}`);

		const reportLine = (result.stdout ?? "")
			.split(/\r?\n/)
			.reverse()
			.find((line) => line.startsWith(LOCK_REPORT_PREFIX));
		assert.ok(reportLine, `process B printed no report:\n${result.stdout}`);
		const report = JSON.parse(reportLine.slice(LOCK_REPORT_PREFIX.length)) as {
			pid: number;
			acquired: string | null;
			foreignToken: string;
			lockExists: boolean;
			lockRecord: string | null;
		};

		assert.notEqual(report.pid, process.pid, "process B must run in its own process");
		assert.equal(report.acquired, null, "process B must not steal a fresh lock held by process A");
		assert.notEqual(report.foreignToken, ownerToken, "process B must release with a different owner token");
		assert.equal(report.lockExists, true, "a non-owner release must be a no-op");
		assert.equal(report.lockRecord, ownedRecord, "the lock record must still carry process A's token");

		// Back in process A: the lock survived the foreign release and is still held.
		assert.equal(fs.existsSync(lockPath), true, "the lock must remain held by process A");
		assert.equal(fs.readFileSync(lockPath, "utf-8"), ownedRecord);
		assert.equal(tryAcquireFileLock(lockPath, 60_000), null, "a held lock must not be re-acquirable");

		releaseFileLock(lockPath, ownerToken);
		assert.equal(fs.existsSync(lockPath), false, "the owner must still be able to release its lock");
	} finally {
		setStorage(originalStorage);
	}
});
