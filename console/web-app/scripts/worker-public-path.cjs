// SPDX-License-Identifier: AGPL-3.0-or-later
// CRA uses "./" relative to the document. Inside a worker this resolves to
// static/js/static/js/... instead. Webpack can infer the base from the script
// URL in both contexts, including when Console lives under a reverse proxy.
const { createRequire } = require("node:module");
const app = createRequire(process.cwd() + "/package.json");
const configPath = app.resolve("react-scripts/config/webpack.config");
const configure = app(configPath);
require.cache[configPath].exports = (env) => {
  const config = configure(env);
  config.output.publicPath = "auto";
  return config;
};
