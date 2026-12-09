// src/webview-html.ts
var attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function webviewCsp(o) {
  check(o);
  const door = `http://127.0.0.1:${o.port} ws://127.0.0.1:${o.port} http://localhost:${o.port} ws://localhost:${o.port}`;
  return [
    "default-src 'none'",
    `script-src 'nonce-${o.nonce}'`,
    `style-src ${o.cspSource} 'nonce-${o.nonce}'`,
    `img-src ${o.cspSource} data:`,
    `font-src ${o.cspSource}`,
    `connect-src ${door}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "object-src 'none'"
  ].join("; ");
}
function check(o) {
  if (o.nonce !== void 0 && !/^[A-Za-z0-9+/_=-]{16,}$/.test(o.nonce)) throw new Error("The nonce is at least 16 characters of base64 or hex");
  if (o.port !== void 0 && !(Number.isInteger(o.port) && o.port >= 1024 && o.port <= 65535)) throw new Error("The door's port is a number from 1024 to 65535");
  if (o.cspSource !== void 0 && (!o.cspSource || /[\s;,'"<>]/.test(o.cspSource))) throw new Error("cspSource is one source, as webview.cspSource gives it");
  if (o.base !== void 0) {
    let u;
    try {
      u = new URL(o.base);
    } catch {
      throw new Error("The base is an absolute URI");
    }
    if (!o.base.endsWith("/") || u.search || u.hash || /["<>\s]/.test(o.base)) throw new Error("The base is the folder's URI, ending in /");
  }
  if (o.lang !== void 0 && !/^(en|zh|ja)$/.test(o.lang)) throw new Error("The language is en, zh or ja");
}
function webviewHtml(o) {
  check(o);
  const csp = webviewCsp(o);
  return `<!doctype html>
<html lang="${o.lang ?? "en"}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${attr(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Scholay Workbench</title>
<link rel="stylesheet" href="${attr(o.base)}app.css" nonce="${o.nonce}">
<script type="module" src="${attr(o.base)}app.js" nonce="${o.nonce}"></script>
</head>
<body class="theme-light"></body>
</html>
`;
}
export {
  webviewCsp,
  webviewHtml
};
