import { type Plugin, defineConfig } from "vite";

const site = process.env["SITE_URL"] ?? process.env["URL"];

const sharing = (home: string): Plugin => ({
  name: "sharing",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { property: "og:url", content: home } },
    { tag: "meta", attrs: { property: "og:image", content: new URL("share.jpg", home).href } },
    { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
  ],
});

export default defineConfig({
  base: "./",
  plugins: site ? [sharing(site.endsWith("/") ? site : `${site}/`)] : [],
  build: {
    target: "es2024",
    license: { fileName: "licenses.md" },
  },
});
