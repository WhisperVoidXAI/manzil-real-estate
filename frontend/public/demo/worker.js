// Live demo only: runs the real FastAPI backend in this worker with Pyodide. See demo/README.md.
// "pyc" is the same release with precompiled Python, which starts about three times faster.
import { loadPyodide } from "https://cdn.jsdelivr.net/pyodide/v314.0.8/pyc/pyodide.mjs";

const DB = "/demo/demo.db";
const params = new URL(self.location.href).searchParams;
const prefix = params.get("prefix");
const store = `${prefix.toLowerCase()}-demo`;
const stage = (part) => self.postMessage({ type: "stage", part });

/* The visitor's own copy of the database is kept in IndexedDB, so a reload keeps their changes. */
function idb(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(store, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("files");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("files", mode);
      const req = run(tx.objectStore("files"));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}

let info;
let asOf;
let py;
let saving;
function saveSoon() {
  clearTimeout(saving);
  saving = setTimeout(() => {
    idb("readwrite", (s) => s.put({ version: info.version, asOf, bytes: py.FS.readFile(DB) }, "db")).catch(() => {});
  }, 600);
}

async function boot() {
  stage(0.05);
  const fresh = (name, key) => fetch(new URL(name + (key ? `?v=${key}` : ""), self.location.href), key ? {} : { cache: "no-cache" });
  info = await (await fresh("backend.json")).json();
  const [runtime, bundle, saved] = await Promise.all([
    loadPyodide({
      env: { HOME: "/demo", [`${prefix}_DATABASE_URL`]: `sqlite:///${DB}`, [`${prefix}_AI_PROVIDER`]: "mock", [`${prefix}_SEED_DEMO_DATA`]: "false" },
    }).then((r) => { stage(0.35); return r; }),
    fresh("backend.zip", info.version).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }),
    idb("readonly", (s) => s.get("db")).catch(() => null),
  ]);
  py = runtime;
  await py.loadPackage(["fastapi", "sqlalchemy", "pydantic", "numpy", "dnspython", "idna"], { messageCallback() {} });
  stage(0.7);
  py.FS.mkdirTree("/demo");
  py.unpackArchive(bundle, "zip", { extractDir: "/demo" });
  asOf = info.as_of;
  if (saved?.version === info.version) {
    py.FS.writeFile(DB, saved.bytes);
    asOf = saved.asOf;
  }
  await py.runPythonAsync("import sys; sys.path.insert(0, '/demo'); import bridge");
  stage(0.8);
  const bridge = py.globals.get("bridge");
  asOf = bridge.start(asOf);
  stage(1);
  return bridge;
}

const ready = boot();
ready.then(() => self.postMessage({ type: "ready" }), (e) => self.postMessage({ type: "failed", error: String(e?.message ?? e) }));

const jobs = {
  async http({ id, method, path, headers, body }) {
    const bridge = await ready;
    const [pathname, query = ""] = path.split("?");
    const args = [py.toPy(headers), py.toPy(new TextEncoder().encode(body ?? ""))];
    const result = await bridge.http(method, decodeURIComponent(pathname), query, ...args);
    const [status, head, bytes] = result.toJs();
    [result, ...args].forEach((p) => p.destroy());
    self.postMessage({ type: "http", id, status, headers: head, body: bytes });
    if (method !== "GET") saveSoon();
  },
  async open({ id, path }) {
    const bridge = await ready;
    const [pathname, query = ""] = path.split("?");
    await bridge.socket(id, pathname, query, (kind, text) => self.postMessage({ type: "socket", id, kind, text }));
  },
  async send({ id, text }) {
    (await ready).socket_input(id, text ?? undefined);
  },
  async reset({ id }) {
    clearTimeout(saving);
    await idb("readwrite", (s) => s.clear()).catch(() => {});
    self.postMessage({ type: "http", id, status: 204, headers: [], body: null });
  },
};

self.onmessage = ({ data }) => {
  jobs[data.job](data).catch((e) => self.postMessage({ type: "error", id: data.id, error: String(e?.message ?? e) }));
};
