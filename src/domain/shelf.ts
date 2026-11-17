export type ShelfRegistry = {
  default?: string;
  shelves: Map<string, string>;
};

export type ShelfPathLocation = {
  insideLibrary: boolean;
  insideLocal: boolean;
};

const SHELF_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateShelfRegistration(
  name: string,
  path: string,
  registry: ShelfRegistry,
  location: ShelfPathLocation,
): string | undefined {
  if (!SHELF_NAME_PATTERN.test(name)) {
    return `invalid shelf name ${JSON.stringify(name)}: use lowercase kebab-case`;
  }
  const registeredPath = registry.shelves.get(name);
  if (registeredPath !== undefined && registeredPath !== path) {
    return `shelf name ${JSON.stringify(name)} is already registered for another path`;
  }
  for (const [registeredName, registeredShelfPath] of registry.shelves) {
    if (registeredName !== name && registeredShelfPath === path) {
      return `path is already registered as shelf ${JSON.stringify(registeredName)}`;
    }
  }
  if (location.insideLibrary && !location.insideLocal) {
    return "a path inside the Library must be under local/";
  }
  return undefined;
}

export function registerShelf(
  registry: ShelfRegistry,
  name: string,
  path: string,
  makeDefault: boolean,
): ShelfRegistry {
  const shelves = new Map(registry.shelves);
  shelves.set(name, path);
  return {
    default: makeDefault || registry.default === undefined ? name : registry.default,
    shelves,
  };
}
