import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, test } from "node:test";
import { COMMANDS, describeModule, helpText } from "../src/adapters/cli.ts";
import { ERROR_CODES } from "../src/domain/errors.ts";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const SCRIPT = join(PROJECT_ROOT, "scripts", "library.ts");
const SPECIFIC_CODES = [
  "entry-not-found",
  "shelf-not-found",
  "ambiguous-entry",
  "invalid-entry",
  "not-committed",
  "unsupported-runtime",
];

/** Runs the Library with a temporary config folder, so no test reads or writes the real shelf registry. */
function run(
  args: string[],
  env: Record<string, string> = {},
): { status: number | null; stdout: string; stderr: string } {
  const config = mkdtempSync(join(tmpdir(), "library-describe-"));
  try {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: PROJECT_ROOT,
      encoding: "utf8",
      env: { ...process.env, XDG_CONFIG_HOME: config, ...env },
    });
  } finally {
    rmSync(config, { recursive: true, force: true });
  }
}

/** The command names that the help text lists; the `shelf` commands have two words. */
function helpCommands(text: string): string[] {
  const lines = text.split("\n");
  return lines
    .slice(lines.indexOf("Commands:") + 1)
    .filter((line) => line.startsWith("  "))
    .map((line) => {
      const words = line.trim().split(" ");
      return words[0] === "shelf" ? `shelf ${words[1]}` : words[0];
    });
}

describe("describe", () => {
  test("lists every command that the help text lists, and no other", () => {
    const help = run(["--help"]);
    assert.equal(help.status, 0, help.stderr);
    const described = run(["describe", "--json"]);
    assert.equal(described.status, 0, described.stderr);
    const commands = (JSON.parse(described.stdout) as { commands: Array<{ name: string }> }).commands.map(
      ({ name }) => name,
    );
    assert.deepEqual(commands, helpCommands(help.stdout));
    assert.ok(commands.includes("describe"));
  });

  test("prints an empty requires object because the Library calls no other module", () => {
    const description = JSON.parse(run(["describe", "--json"]).stdout) as { requires: Record<string, string> };
    assert.deepEqual(description.requires, {});
  });

  test("lists every error code with its exit code and meaning, including each specific code", () => {
    const description = JSON.parse(run(["describe", "--json"]).stdout) as {
      module: string;
      errors: Array<{ code: string; category: string; exit_code: number; meaning: string }>;
    };
    assert.equal(description.module, "library");
    assert.deepEqual(
      description.errors.map(({ code }) => code),
      Object.keys(ERROR_CODES),
    );
    for (const code of SPECIFIC_CODES)
      assert.ok(
        description.errors.some((error) => error.code === code),
        code,
      );
    for (const error of description.errors) {
      assert.equal(error.exit_code, { usage: 1, "not-found": 2, refused: 3, external: 4 }[error.category], error.code);
      assert.ok(error.meaning.length > 0, error.code);
    }
  });

  test("says that find matches every word and that --status archived includes archived entries", () => {
    const { commands } = JSON.parse(run(["describe", "--json"]).stdout) as {
      commands: Array<{
        name: string;
        summary: string;
        arguments: { prefixItems: Array<{ description: string }> };
        options: { properties: Record<string, { description: string }> };
      }>;
    };
    const find = commands.find(({ name }) => name === "find")!;
    assert.match(find.summary, /every word of the text .* --status archived/);
    assert.match(find.arguments.prefixItems[0]!.description, /must all occur .* in any order/);
    assert.match(find.options.properties.status!.description, /archived includes archived entries/);
  });

  test("prints the module and a prose list of commands without --json", () => {
    const result = run(["describe"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^library \S+\nCommands:\n  find \[<text>\]/);
    assert.match(result.stdout, /\nError codes:\n  usage \(exit 1\): /);
  });

  test("lists the shelf commands, and neither init, shelves, nor a --default option", () => {
    const commands = (
      JSON.parse(run(["describe", "--json"]).stdout) as {
        commands: Array<{ name: string; options: { properties: Record<string, unknown>; required: string[] } }>;
      }
    ).commands;
    const names = commands.map(({ name }) => name);
    for (const name of ["shelf list", "shelf create", "shelf clone", "shelf sync", "shelf remote"])
      assert.ok(names.includes(name), name);
    assert.equal(names.includes("init"), false);
    assert.equal(names.includes("shelves"), false);
    for (const command of commands) assert.equal("default" in command.options.properties, false, command.name);
    const create = commands.find(({ name }) => name === "shelf create")!;
    assert.deepEqual(create.options.required, ["path", "remote"]);
    assert.deepEqual(commands.find(({ name }) => name === "add")!.options.required, ["shelf"]);
  });

  test("init and shelves are unknown commands", () => {
    for (const args of [["init", "work", "/tmp/work"], ["shelves"]]) {
      const result = run([...args, "--json"]);
      assert.equal(result.status, 1, args.join(" "));
      const error = JSON.parse(result.stdout).error;
      assert.equal(error.code, "usage");
      assert.match(error.message, /^usage: library <find\|show\|list\|check\|shelf\|/);
    }
  });

  test("an invalid read sync interval fails with usage; a valid one runs", () => {
    for (const value of ["abc", "-1", "1.5"]) {
      const result = run(["find", "--json"], { LIBRARY_READ_SYNC_INTERVAL_MS: value });
      assert.equal(result.status, 1, value);
      assert.equal(JSON.parse(result.stdout).error.code, "usage");
      assert.match(JSON.parse(result.stdout).error.message, /LIBRARY_READ_SYNC_INTERVAL_MS/);
    }
    assert.equal(run(["find", "--json"], { LIBRARY_READ_SYNC_INTERVAL_MS: "0" }).status, 0);
  });

  test("refuses arguments", () => {
    const result = run(["describe", "extra", "--json"]);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).error.code, "usage");
  });
});

describe("command table", () => {
  test("gives every command a summary, schemas, output fields, and known error codes", () => {
    for (const command of COMMANDS) {
      assert.ok(command.summary.trim().length > 0, `${command.name}: summary`);
      assert.equal(command.arguments.type, "array", `${command.name}: arguments schema`);
      assert.ok(Array.isArray(command.arguments.prefixItems), `${command.name}: arguments schema items`);
      assert.equal(command.options.type, "object", `${command.name}: options schema`);
      assert.equal(typeof command.options.properties, "object", `${command.name}: options schema properties`);
      assert.ok(Object.keys(command.output.fields).length > 0, `${command.name}: output fields`);
      assert.ok(command.errors.length > 0, `${command.name}: error codes`);
      assert.ok(command.errors.includes("usage"), `${command.name}: usage error`);
      for (const code of command.errors) assert.ok(code in ERROR_CODES, `${command.name}: ${code}`);
    }
  });

  test("gives every option a type that the parser reads", () => {
    for (const command of COMMANDS) {
      for (const [name, option] of Object.entries(command.options.properties as Record<string, { type?: unknown }>)) {
        assert.ok(["string", "boolean", "integer"].includes(option.type as string), `${command.name} --${name}`);
      }
    }
  });

  test("names each command once, and the help text has one line per command", () => {
    const names = COMMANDS.map(({ name }) => name);
    assert.equal(new Set(names).size, names.length);
    assert.deepEqual(helpCommands(helpText()), names);
  });

  test("describe prints the table without the parsers", () => {
    const description = describeModule({ module: "library", version: "9.9.9" });
    assert.equal(description.version, "9.9.9");
    assert.deepEqual(
      description.commands.map(({ name }) => name),
      COMMANDS.map(({ name }) => name),
    );
    assert.ok(description.commands.every((command) => !("parse" in command)));
  });

  test("names each specific code of a caller-relevant case in at least one command", () => {
    const used = new Set(COMMANDS.flatMap(({ errors }) => errors));
    for (const code of SPECIFIC_CODES.filter((code) => code !== "unsupported-runtime"))
      assert.ok(used.has(code as never), code);
  });
});
