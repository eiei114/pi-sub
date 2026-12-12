import * as fs from "node:fs";

/**
 * Identify a directory by device and inode.
 *
 * A directory `fs.watch` stays attached to the original directory when that directory is
 * removed or replaced, and on Linux it reports only a `rename` event without `error` or
 * `close`. Watchers compare this identity on `rename` events to detect that case.
 * Returns `undefined` when the path is missing or is not a directory.
 */
export function readDirectoryIdentity(dir: string): string | undefined {
	try {
		const stat = fs.statSync(dir, { throwIfNoEntry: false });
		return stat?.isDirectory() ? `${stat.dev}:${stat.ino}` : undefined;
	} catch {
		return undefined;
	}
}
