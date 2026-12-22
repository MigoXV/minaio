// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";

// MDS bundles React 18's JSX factories. Keep its remaining legacy controls
// on the same runtime as the application until their migration is complete.
const require = createRequire(process.cwd() + "/package.json");
const file = require.resolve("mds");
const input = fs.readFileSync(file, "utf8");
const hash = (source) => createHash("sha256").update(source).digest("hex");
const upstream = "2ccd0304188915f235578ca30795f59db2a5d98382d85a86c6ee704a56dc6e15";
const patched = "6c08c2047549dca11008011666d25588519710cb9d58d6b979506e050820f435";
if (hash(input) !== patched) {
  if (hash(input) !== upstream) throw Error("Review the updated MDS JSX bundle");
  const output =
    input.slice(0, input.indexOf("var S,")) +
    'import * as k from "react/jsx-runtime";\n' +
    input.slice(input.indexOf("const O ="));
  if (hash(output) !== patched) throw Error("MDS JSX replacement failed");
  fs.writeFileSync(file, output);
}
