import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { SyncStateFile } from "../src/adapters/sync-state.ts";
import type { SyncStatePort } from "../src/commands/ports.ts";
import { MemorySyncState } from "./fakes/fake-environment.ts";

// The SyncStatePort contract: MemorySyncState must behave like SyncStateFile in a real
// config folder (testing-boundaries skill, rule 2).

export function syncStateContract(name: string, open: () => SyncStatePort): void {
  describe(`SyncStatePort contract: ${name}`, () => {
    test("knows no attempt for a shelf it has not recorded", () => {
      assert.equal(open().lastAttempt("work"), undefined);
    });

    test("keeps the latest attempt of each shelf", () => {
      const state = open();
      state.record("work", 1000);
      state.record("private", 2000);
      state.record("work", 3000);
      assert.equal(state.lastAttempt("work"), 3000);
      assert.equal(state.lastAttempt("private"), 2000);
    });
  });
}

syncStateContract("MemorySyncState", () => new MemorySyncState());

const temporaries: string[] = [];
after(() => {
  for (const folder of temporaries) rmSync(folder, { recursive: true, force: true });
});

syncStateContract("SyncStateFile", () => {
  const temporary = mkdtempSync(join(tmpdir(), "library-sync-contract-"));
  temporaries.push(temporary);
  return new SyncStateFile(join(temporary, "config"));
});
