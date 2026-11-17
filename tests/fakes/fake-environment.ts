import { registerShelf, type ShelfRegistry } from "../../src/domain/shelf.ts";
import type { LibraryEnvironment, ResolvedShelfPath, ShelfAdapters, ShelfRegistryPort } from "../../src/commands/ports.ts";
import { FakeGit } from "./fake-git.ts";
import { MemoryStore } from "./memory-store.ts";

export class FakeShelfRegistry implements ShelfRegistryPort {
  state: ShelfRegistry = { shelves: new Map() };
  registerCalls = 0;
  registerError?: string;

  read(): ShelfRegistry {
    return { ...(this.state.default ? { default: this.state.default } : {}), shelves: new Map(this.state.shelves) };
  }

  register(name: string, path: string, makeDefault: boolean): { error?: string } {
    this.registerCalls += 1;
    if (this.registerError) return { error: this.registerError };
    this.state = registerShelf(this.state, name, path, makeDefault);
    return {};
  }

  resolvePath(path?: string, name?: string): ResolvedShelfPath {
    const resolved = path?.startsWith("/")
      ? path
      : path
        ? `/cwd/${path}`
        : `/library/local/shelves/${name}`;
    return {
      path: resolved,
      insideLibrary: resolved === "/library" || resolved.startsWith("/library/"),
      insideLocal: resolved.startsWith("/library/local/"),
    };
  }
}

export class FakeEnvironment implements LibraryEnvironment {
  readonly registry = new FakeShelfRegistry();
  readonly stores = new Map<string, MemoryStore>();
  readonly repositories = new Map<string, FakeGit>();
  legacyData = false;

  addShelf(name: string, path = `/shelves/${name}`, store = new MemoryStore(name), git = new FakeGit(true)): void {
    this.registry.state.shelves.set(name, path);
    this.stores.set(name, store);
    this.repositories.set(name, git);
    if (!this.registry.state.default) this.registry.state.default = name;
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

  hasLegacyData(): boolean {
    return this.legacyData;
  }
}
