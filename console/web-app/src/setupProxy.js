// SPDX-License-Identifier: AGPL-3.0-or-later
const { createProxyMiddleware } = require("http-proxy-middleware");

module.exports = function (app) {
  app.use(
    createProxyMiddleware(
      ["/api", "/ws/objectManager"],
      {
        target: process.env.MINAIO_CONSOLE_API_URL || "http://127.0.0.1:9001",
        // Keep the browser's Host and Origin so the Go server can validate
        // management writes and WebSocket upgrades with its normal checks.
        changeOrigin: false,
        ws: true,
      },
    ),
  );
};
