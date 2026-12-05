import { registerShelf, setShelfRemote, type ShelfRegistry } from "../../src/domain/shelf.ts";
import type {
  Clock,
  LibraryEnvironment,
  ResolvedShelfPath,
  ShelfAdapters,
  ShelfRegistryPort,
  SyncStatePort,
} from "../../src/commands/ports.ts";
import { FakeGit } from "./fake-git.ts";
import { MemoryStore } from "./memory-store.ts";

export class FakeShelfRegistry implements ShelfRegistryPort {
  readonly location = "/config/nautilus-library/shelves.json";
  state: ShelfRegistry = { shelves: new Map() };
  registerCalls = 0;
  registerError?: string;
  /** Whether the next `migrateFromLegacy` call migrates. */
  legacy = false;

  read(): ShelfRegistry {
    return { shelves: new Map([...this.state.shelves].map(([name, registration]) => [name, { ...registration }])) };
  }

  register(name: string, path: string, remote: string | null): { error?: string } {
    this.registerCalls += 1;
    if (this.registerError) return { error: this.registerError };
    this.state = registerShelf(this.state, name, path, remote);
    return {};
  }

  setRemote(name: string, url: string): { error?: string } {
    if (this.registerError) return { error: this.registerError };
    this.state = setShelfRemote(this.state, name, url);
    return {};
  }

  migrateFromLegacy(): boolean {
    const migrated = this.legacy;
    this.legacy = false;
    return migrated;
  }

  resolvePath(path: string): ResolvedShelfPath {
    const resolved = path.startsWith("/") ? path : `/cwd/${path}`;
    return { path: resolved, insideLibrary: this.insideRoot(resolved) };
  }

  insideRoot(path: string): boolean {
    return path === "/library" || path.startsWith("/library/");
  }
}

export class MemorySyncState implements SyncStatePort {
  readonly attempts = new Map<string, number>();

  lastAttempt(name: string): number | undefined {
    return this.attempts.get(name);
  }

  record(name: string, time: number): void {
    this.attempts.set(name, time);
  }
}

export class FakeClock implements Clock {
  time = 1_000_000_000_000;

  now(): number {
    return this.time;
  }
}

export class FakeEnvironment implements LibraryEnvironment {
  readonly registry = new FakeShelfRegistry();
  readonly syncState = new MemorySyncState();
  readonly clock = new FakeClock();
  syncIntervalMs = 15 * 60 * 1000;
  readonly stores = new Map<string, MemoryStore>();
  readonly repositories = new Map<string, FakeGit>();

  /** Adds a shelf with a remote; pass `null` for a shelf without one. */
  addShelf(
    name: string,
    path = `/shelves/${name}`,
    store = new MemoryStore(name),
    git = new FakeGit(true),
    remote: string | null = `/remotes/${name}.git`,
  ): void {
    this.registry.state.shelves.set(name, { path, remote });
    this.stores.set(name, store);
    this.repositories.set(name, git);
    if (remote !== null) git.origin = remote;
  }

  openShelf(name: string, _path: string): ShelfAdapters {
    let store = this.stores.get(name);
    if (!store) {
      store = new MemoryStore(name);
      store.status = "missing";
      this.stores.set(name, store);
    }
    let git = this.repositories.get(name);
    if (!git) {
      git = new FakeGit(false);
      this.repositories.set(name, git);
    }
    return { store, git };
  }
}
