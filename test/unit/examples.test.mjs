// Every example imports only names the package exports, so the examples
// people copy can't drift from the library.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const entries = {
  "@zrzur/sdk": await import("../../lib/index.js"),
  "@zrzur/sdk/bot": await import("../../lib/bot/index.js"),
};

const dirs = ["../../examples/", "../../examples/discordjs/"];

test("examples import names that exist", () => {
  let checked = 0;
  for (const dir of dirs) {
    const url = new URL(dir, import.meta.url);
    for (const file of readdirSync(url).filter((f) => f.endsWith(".mjs"))) {
      const source = readFileSync(new URL(file, url), "utf8");
      for (const [, names, from] of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*"(@zrzur\/sdk(?:\/bot)?)"/g)) {
        for (const name of names.split(",").map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
          if (name.startsWith("type ")) continue;
          assert.ok(name in entries[from], `${dir}${file}: ${from} has no export ${name}`);
          checked++;
        }
      }
    }
  }
  assert.ok(checked > 20);
});
