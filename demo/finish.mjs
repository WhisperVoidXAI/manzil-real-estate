// After `next build` in demo mode: make reloading or sharing a page such as /product/5/ work on GitHub Pages.
// Pages serves 404.html for unknown paths; this one loads the page that was built and puts the real id into it.
import { readFileSync, writeFileSync } from "node:fs";

const front = new URL("../frontend/", import.meta.url);
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const routes = JSON.parse(readFileSync(new URL("src/lib/demo-routes.json", front), "utf8"));

writeFileSync(new URL("out/404.html", front), `<!doctype html><meta charset="utf-8"><title>…</title><script>
var base = ${JSON.stringify(base)};
var m = new RegExp(${JSON.stringify(`^/(${routes.join("|")})/([\\w-]+)/?$`)}).exec(location.pathname.slice(base.length));
if (m) {
  if (!location.pathname.endsWith("/")) history.replaceState(null, "", location.pathname + "/" + location.search);
  fetch(base + "/" + m[1] + "/demo-param/").then(function (r) { return r.text(); }).then(function (html) {
    document.open(); document.write(html.split("demo-param").join(m[2])); document.close();
  });
} else location.replace(base + "/");
</script>
`);
