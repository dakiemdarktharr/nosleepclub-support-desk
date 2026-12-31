import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const root = import.meta.dirname, shim = (name: string) => path.join(root, "shims", name);

/** The page's own address is after the "#", so page code must read it from there. */
const hashAddresses: Plugin = {
  name: "hash-addresses",
  enforce: "pre",
  transform(code, id) {
    if (!/[\\/]src[\\/](app|components|lib)[\\/]/.test(id) || /request-detail/.test(id) || !/window\.(location|history\.replaceState)/.test(code)) return;
    const changed = code.replaceAll("window.location", "siteLocation").replaceAll("window.history.replaceState", "replaceAddress");
    return { code: `${changed}\nimport { siteLocation, replaceAddress } from ${JSON.stringify(shim("navigation.tsx"))};`, map: null };
  },
};

/** Puts the script and the styles inside the page, so it opens from disk by double-clicking. */
const oneFile: Plugin = {
  name: "one-file",
  enforce: "post",
  generateBundle(_, bundle) {
    const page = Object.values(bundle).find((file) => file.fileName.endsWith(".html"));
    if (page?.type !== "asset") throw new Error("No page was built.");
    let html = String(page.source).replace(/<script type="module".*?<\/script>|<link rel="(?:stylesheet|modulepreload)".*?>/gs, "");
    for (const file of Object.values(bundle)) {
      if (file === page) continue;
      if (file.type === "chunk") html = html.replace("</body>", () => `<script type="module">${file.code.replaceAll("</script", "<\\/script").replace(/__VITE_PRELOAD__\w*/g, "void 0")}</script></body>`);
      else if (file.fileName.endsWith(".css")) html = html.replace("</head>", () => `<style>${String(file.source)}</style></head>`);
      else throw new Error(`${file.fileName} was not put inside the page.`);
      delete bundle[file.fileName];
    }
    page.source = html;
  },
};

export default defineConfig({
  logLevel: "warn",
  root,
  publicDir: false,
  css: { postcss: path.join(root, "..") },
  oxc: { jsx: { runtime: "automatic" } },
  define: { "process.env": "globalThis.process.env", "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [hashAddresses, oneFile],
  resolve: {
    alias: [
      { find: /^@\/components\/site-access$|^\.\/site-access$/, replacement: shim("site-access.tsx") },
      { find: "@/lib/page-title", replacement: shim("page-title.ts") },
      { find: "@", replacement: path.join(root, "../src") },
      { find: "next/link", replacement: shim("navigation.tsx") },
      { find: "next/navigation", replacement: shim("navigation.tsx") },
      { find: "next/image", replacement: shim("image.tsx") },
      { find: "node:crypto", replacement: shim("crypto.ts") },
      { find: "node:async_hooks", replacement: shim("async-hooks.ts") },
      { find: "node:path", replacement: shim("path.ts") },
      { find: /^(node:fs|mongodb|openai|next\/server)$/, replacement: shim("server.ts") },
    ],
  },
  build: {
    outDir: path.join(root, "../out"),
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 5000,
    rolldownOptions: { onLog: (level, log, handler) => { if (log.code !== "MODULE_LEVEL_DIRECTIVE") handler(level, log); }, output: { codeSplitting: false } },
  },
});
