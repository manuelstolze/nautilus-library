import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  isSyncDue,
  migrateLegacyRegistry,
  noRemoteWarning,
  registerShelf,
  remoteProblem,
  setShelfRemote,
  validateShelfRegistration,
  type ShelfRegistry,
} from "../src/domain/shelf.ts";

const emptyRegistry = (): ShelfRegistry => ({ shelves: new Map() });
const externalPath = { insideLibrary: false };
const at = (path: string, remote: string | null = null) => ({ path, remote });

describe("shelf registration rules", () => {
  test("accepts a new name and resolved path", () => {
    assert.equal(
      validateShelfRegistration("work", "/tmp/work", emptyRegistry(), externalPath),
      undefined,
    );
  });

  test("allows registering the same name and path again", () => {
    const registry: ShelfRegistry = { shelves: new Map([["work", at("/tmp/work")]]) };
    assert.equal(
      validateShelfRegistration("work", "/tmp/work", registry, externalPath),
      undefined,
    );
  });

  test("rejects invalid names, duplicate names, duplicate paths, and unsafe paths", () => {
    const registry: ShelfRegistry = {
      shelves: new Map([
        ["work", at("/shelves/work")],
        ["private", at("/shelves/private")],
      ]),
    };
    assert.match(
      validateShelfRegistration("Work", "/shelves/new", registry, externalPath)!,
      /lowercase kebab-case/,
    );
    assert.match(
      validateShelfRegistration("work", "/shelves/other", registry, externalPath)!,
      /already registered/,
    );
    assert.match(
      validateShelfRegistration("new", "/shelves/private", registry, externalPath)!,
      /already registered/,
    );
    assert.equal(
      validateShelfRegistration("new", "/library/local/x", emptyRegistry(), { insideLibrary: true }),
      "a shelf must not lie inside the Library root",
    );
  });

  test("registers shelves with their remotes and has no default", () => {
    const first = registerShelf(emptyRegistry(), "work", "/shelves/work", "git@host:work.git");
    const second = registerShelf(first, "private", "/shelves/private", null);
    assert.deepEqual([...second.shelves], [
      ["work", at("/shelves/work", "git@host:work.git")],
      ["private", at("/shelves/private")],
    ]);
    assert.equal("default" in second, false);
  });

  test("records or replaces a remote and leaves unknown shelves alone", () => {
    const registry = registerShelf(emptyRegistry(), "private", "/shelves/private", null);
    const set = setShelfRemote(registry, "private", "git@host:private.git");
    assert.deepEqual(set.shelves.get("private"), at("/shelves/private", "git@host:private.git"));
    assert.deepEqual(setShelfRemote(set, "private", "/srv/private.git").shelves.get("private")?.remote, "/srv/private.git");
    assert.equal(setShelfRemote(set, "unknown", "/srv/x.git"), set);
  });

  test("checks the form of a remote URL", () => {
    assert.equal(remoteProblem("git@github.com:owner/shelf.git"), undefined);
    assert.equal(remoteProblem("/srv/shelf.git"), undefined);
    assert.match(remoteProblem("")!, /empty/);
    assert.match(remoteProblem("--upload-pack=x")!, /must not start with -/);
    assert.match(remoteProblem("a b")!, /whitespace/);
  });
});

describe("legacy registry migration", () => {
  test("keeps every shelf without a remote and drops the default", () => {
    const migrated = migrateLegacyRegistry({
      default: "private",
      shelves: new Map([
        ["work", "/shelves/work"],
        ["private", "/shelves/private"],
      ]),
    });
    assert.deepEqual(migrated, {
      shelves: new Map([
        ["work", at("/shelves/work")],
        ["private", at("/shelves/private")],
      ]),
    });
  });
});

describe("sync timing", () => {
  const interval = 15 * 60 * 1000;

  test("is due without an earlier attempt", () => {
    assert.equal(isSyncDue(undefined, 1000, interval), true);
  });

  test("is not due within the interval and due once it has passed", () => {
    assert.equal(isSyncDue(1000, 1000 + interval - 1, interval), false);
    assert.equal(isSyncDue(1000, 1000 + interval, interval), true);
  });

  test("is always due with interval 0", () => {
    assert.equal(isSyncDue(1000, 1000, 0), true);
  });

  test("names the shelf and the command that adds a remote", () => {
    assert.match(noRemoteWarning("private"), /^private: .*`library shelf remote private <url>`/);
  });
});
