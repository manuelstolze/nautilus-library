import { readFileSync } from "node:fs";
import type { Input } from "../commands/ports.ts";

/** Reads standard input once. A terminal gives no input, so commands see it as empty. */
export class StdinInput implements Input {
  readStdin(): string {
    if (process.stdin.isTTY) return "";
    try {
      return readFileSync(0, "utf8");
    } catch {
      return "";
    }
  }
}
