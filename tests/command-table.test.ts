import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { COMMANDS, parseArgs, type CommandSpec, type JsonSchema, type Options } from "../src/adapters/cli.ts";
import { LibraryError } from "../src/domain/errors.ts";

// The parser and `describe` read the same COMMANDS table. These tests keep each entry's
// parse hook and its listed options from drifting apart.

type Scanned = Parameters<CommandSpec["parse"]>[0];

/** A Map that records every option name it is asked for. */
class RecordingValues extends Map<string, string> {
  readonly read = new Set<string>();

  override get(name: string): string | undefined {
    this.read.add(name);
    return super.get(name);
  }

  override has(name: string): boolean {
    this.read.add(name);
    return super.has(name);
  }
}

/** A Set that records every flag name it is asked for. */
class RecordingFlags extends Set<string> {
  readonly read = new Set<string>();

  override has(name: string): boolean {
    this.read.add(name);
    return super.has(name);
  }
}

function listedOptions(spec: CommandSpec): Record<string, JsonSchema> {
  return spec.options.properties as Record<string, JsonSchema>;
}

/** A valid sample for a string schema: its first allowed value, or a plain word. */
function sample(schema: JsonSchema): string {
  return Array.isArray(schema.enum) ? String(schema.enum[0]) : "alpha";
}

function positionals(spec: CommandSpec): string[] {
  return (spec.arguments.prefixItems as JsonSchema[]).map(sample);
}

/** The command's words, every positional argument, and every option its table entry lists. */
function fullArguments(spec: CommandSpec): string[] {
  const args = [...spec.name.split(" "), ...positionals(spec)];
  for (const [name, schema] of Object.entries(listedOptions(spec))) {
    args.push(`--${name}`);
    if (schema.type === "string") args.push(sample(schema));
    if (schema.type === "integer") args.push("3");
  }
  return args;
}

/** The Options property that an option fills: `replaced-by` fills `replacedBy`. */
function property(option: string): keyof Options {
  return option.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()) as keyof Options;
}

function freshOptions(spec: CommandSpec): Options {
  return { command: spec.name, json: false, all: false, stale: false, months: 6, smallFix: false };
}

const ALL_OPTIONS = [...new Set(COMMANDS.flatMap((spec) => Object.keys(listedOptions(spec))))];

describe("command table and parser", () => {
  for (const spec of COMMANDS) {
    test(`${spec.name}: the parse hook reads exactly the options its table entry lists`, () => {
      const listed = listedOptions(spec);
      const values = new RecordingValues();
      const flags = new RecordingFlags();
      const scanned: Scanned = { positional: positionals(spec), values, flags, months: 3 };
      for (const [name, schema] of Object.entries(listed)) {
        if (schema.type === "string") values.set(name, sample(schema));
        else flags.add(name);
      }
      spec.parse(scanned, freshOptions(spec));
      // parseArgs reads --shelf for every command before it calls the hook.
      const read = new Set([...values.read, ...flags.read, "shelf"]);
      const unlistedReads = [...values.read, ...flags.read].filter((name) => !Object.hasOwn(listed, name));
      assert.deepEqual(unlistedReads, [], `${spec.name} reads options its table entry does not list`);
      assert.deepEqual(
        Object.keys(listed).filter((name) => !read.has(name)),
        [],
        `${spec.name} ignores listed options`,
      );
    });

    test(`${spec.name}: accepts every listed option and rejects any other`, () => {
      const args = fullArguments(spec);
      const parsed = parseArgs(args);
      assert.equal(parsed.command, spec.name);
      for (const [name, schema] of Object.entries(listedOptions(spec))) {
        const expected = schema.type === "string" ? sample(schema) : true;
        assert.equal(parsed[property(name)], expected, `--${name}`);
        if (schema.type === "integer") assert.equal(parsed.months, 3);
      }
      const unlisted = ["not-an-option", ...ALL_OPTIONS.filter((name) => !Object.hasOwn(listedOptions(spec), name))];
      for (const name of unlisted) {
        assert.throws(
          () => parseArgs([...args, `--${name}`, "value"]),
          (error: unknown) =>
            error instanceof LibraryError && error.code === "usage" && error.message.includes(`--${name}`),
          `${spec.name} accepted --${name}`,
        );
      }
    });
  }
});
