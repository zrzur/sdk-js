#!/usr/bin/env node
// Copies the starter under a new name: node create-zrzur-activity/index.mjs my-game
// Meant to become `npm create zrzur-activity my-game`.
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HELP = `create-zrzur-activity <folder>

  --sdk <folder>    use the @zrzur/sdk in this folder (built) instead of the one on npm`;
const fail = (text) => {
  console.error(text);
  process.exit(1);
};

let input;
try {
  input = parseArgs({ allowPositionals: true, options: { sdk: { type: "string" }, help: { type: "boolean", short: "h" } } });
} catch (error) {
  fail(`${error.message}\n\n${HELP}`);
}
const { values, positionals } = input;
if (values.help) {
  console.log(HELP);
  process.exit();
}
if (positionals.length !== 1) fail(HELP);

const folder = resolve(positionals[0]);
const name = basename(folder);
if (!/^[a-z0-9][a-z0-9._-]{0,99}$/.test(name)) fail(`"${name}" can't be the name: small letters, digits and - only, such as my-game`);
if (existsSync(folder) && readdirSync(folder).length) fail(`${folder} is not empty`);

cpSync(fileURLToPath(new URL("template", import.meta.url)), folder, { recursive: true });
// npm leaves out a file with its real name
renameSync(join(folder, "_gitignore"), join(folder, ".gitignore"));

const at = join(folder, "package.json");
const project = JSON.parse(readFileSync(at, "utf8"));
project.name = name;
if (values.sdk) {
  // packed as npm would, so that everything is the same as after a release
  const sdk = resolve(values.sdk);
  if (!existsSync(join(sdk, "lib/activities/server.js"))) fail(`No built @zrzur/sdk in ${sdk}. Run "pnpm build" there first.`);
  // from inside its folder: no path goes through a shell, whatever is in its name
  const words = ["npm", "pack", "--ignore-scripts", "--json"];
  const [command, ...rest] = process.platform === "win32" ? ["cmd", "/c", ...words] : words;
  const file = basename([JSON.parse(execFileSync(command, rest, { cwd: sdk }))].flat()[0].filename);
  copyFileSync(join(sdk, file), join(folder, file));
  rmSync(join(sdk, file));
  project.dependencies["@zrzur/sdk"] = `file:${file}`;
}
writeFileSync(at, `${JSON.stringify(project, null, 2)}\n`);

console.log(`
${name} is ready. Next:

  cd ${positionals[0]}
  npm install
  npm run dev

The game is in two files: server.mjs has the rules, page/index.html what people see.`);
