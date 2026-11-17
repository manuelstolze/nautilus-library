import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  registerShelf,
  validateShelfRegistration,
  type ShelfRegistry,
} from "../src/domain/shelf.ts";

const emptyRegistry = (): ShelfRegistry => ({ shelves: new Map() });
const localPath = { insideLibrary: true, insideLocal: true };
const externalPath = { insideLibrary: false, insideLocal: false };

describe("shelf registration rules", () => {
  test("accepts a new name and resolved path", () => {
    assert.equal(
      validateShelfRegistration("work", "/tmp/work", emptyRegistry(), externalPath),
      undefined,
    );
  });

  test("allows registering the same name and path again", () => {
    const registry: ShelfRegistry = {
      default: "work",
      shelves: new Map([["work", "/tmp/work"]]),
    };
    assert.equal(
      validateShelfRegistration("work", "/tmp/work", registry, externalPath),
      undefined,
    );
  });

  test("accepts a path inside local/", () => {
    assert.equal(
      validateShelfRegistration("work", "/library/local/work", emptyRegistry(), localPath),
      undefined,
    );
  });

  test("rejects invalid names, duplicate names, duplicate paths, and unsafe paths", () => {
    const registry: ShelfRegistry = {
      default: "work",
      shelves: new Map([
        ["work", "/shelves/work"],
        ["private", "/shelves/private"],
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
    assert.match(
      validateShelfRegistration("new", "/library/src/x", emptyRegistry(), {
        insideLibrary: true,
        insideLocal: false,
      })!,
      /under local\//,
    );
  });

  test("sets the first shelf as default and can move the default", () => {
    const first = registerShelf(emptyRegistry(), "work", "/shelves/work", false);
    assert.equal(first.default, "work");
    const second = registerShelf(first, "private", "/shelves/private", false);
    assert.equal(second.default, "work");
    const moved = registerShelf(second, "private", "/shelves/private", true);
    assert.equal(moved.default, "private");
    assert.equal(moved.shelves.size, 2);

    const missingDefault: ShelfRegistry = { shelves: new Map([["work", "/shelves/work"]]) };
    assert.equal(registerShelf(missingDefault, "private", "/shelves/private", false).default, "work");
  });
});
