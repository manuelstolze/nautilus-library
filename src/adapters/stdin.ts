import { readFileSync } from "node:fs";
import type { Input } from "../commands/ports.ts";

/**
 * Reads standard input once. A terminal or a closed stdin gives no input, so commands
 * see it as empty. Other read errors are not hidden as empty input.
 */
export class StdinInput implements Input {
  readStdin(): string {
    if (process.stdin.isTTY) return "";
    try {
      return readFileSync(0, "utf8");
    } catch (error) {
      if ((error as { code?: string }).code === "EBADF") return "";
      throw new Error("could not read stdin", { cause: error });
    }
  }
}
