/**
 * Transport for API calls. Normally this is plain `fetch` and `WebSocket`.
 *
 * With NEXT_PUBLIC_DEMO=1 the site is a static export with no server: a web worker runs the real
 * FastAPI backend in the browser (public/demo/worker.js), and requests are passed to it instead.
 */
import routes from "./demo-routes.json";

export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
const PREFIX = "MANZIL";

/** A static export needs its ids at build time. One page is built with this stand-in and reused for every id. */
export const ANY_ID = "demo-param";
export const demoParams = <K extends string>(key: K) => (DEMO ? [{ [key]: ANY_ID } as Record<K, string>] : []);

const dynamicPage = new RegExp(`^/(${routes.join("|")})/([\\w-]+)/([\\w.-]*)$`);

/** "/product/5/index.txt" → the file that was really built, and the id to put back into it. */
export function builtPage(path: string): { file: string; id: string } | null {
  const m = dynamicPage.exec(path);
  if (!m || m[2] === ANY_ID || m[2] === "new") return null;
  return { file: `/${m[1]}/${ANY_ID}/${m[3]}`, id: m[2] };
}

export type DemoState = { part: number; ready: boolean; error: string | null };
let state: DemoState = { part: 0, ready: false, error: null };
const listeners = new Set<() => void>();
export const demoState = {
  get: () => state,
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
};
const update = (next: Partial<DemoState>) => { state = { ...state, ...next }; listeners.forEach((fn) => fn()); };

type Reply = { type: string; id: number; part: number; error: string; status: number; headers: [string, string][]; body: Uint8Array<ArrayBuffer> | null; kind: string; text: string };
let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, { resolve: (r: Response) => void; reject: (e: Error) => void }>();
const sockets = new Map<number, DemoSocket>();

function backend(): Worker {
  if (worker) return worker;
  worker = new Worker(`${BASE_PATH}/demo/worker.js?prefix=${PREFIX}`, { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.type === "stage") update({ part: data.part });
    else if (data.type === "ready") update({ ready: true });
    else if (data.type === "failed") update({ error: data.error });
    else if (data.type === "socket") sockets.get(data.id)?.receive(data.kind, data.text);
    else {
      const job = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.type === "error") job?.reject(new Error(data.error));
      else job?.resolve(new Response(data.status === 204 ? null : data.body, { status: data.status, headers: data.headers }));
    }
  };
  worker.onerror = (e) => update({ error: e.message || "The demo could not start" });
  return worker;
}

function ask(message: Record<string, unknown>): Promise<Response> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    backend().postMessage({ ...message, id });
  });
}

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!DEMO) return fetch(`${API_URL}${path}`, init);
  return ask({ job: "http", method: init.method ?? "GET", path, headers: [...new Headers(init.headers)], body: init.body ?? null });
}

/** The part of the WebSocket interface the app uses, connected to the worker. */
class DemoSocket {
  readyState: number = WebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  private id = nextId++;
  constructor(path: string) {
    sockets.set(this.id, this);
    backend().postMessage({ job: "open", id: this.id, path });
  }
  receive(kind: string, text: string) {
    if (kind === "open") { this.readyState = WebSocket.OPEN; this.onopen?.(); }
    else if (kind === "message") this.onmessage?.({ data: text });
    else if (this.readyState !== WebSocket.CLOSED) { this.readyState = WebSocket.CLOSED; sockets.delete(this.id); this.onclose?.(); }
  }
  send(text: string) { backend().postMessage({ job: "send", id: this.id, text }); }
  close() { backend().postMessage({ job: "send", id: this.id, text: null }); }
}

export function openSocket(path: string): WebSocket {
  return DEMO ? (new DemoSocket(path) as unknown as WebSocket) : new WebSocket(`${API_URL.replace(/^http/, "ws")}${path}`);
}

/** Leave the current page. In the demo this must not reload, because a reload restarts the backend. */
export function goTo(path: string) {
  if (DEMO) window.dispatchEvent(new CustomEvent("demo:go", { detail: path }));
  else window.location.href = path;
}

export const currentPath = () => window.location.pathname.slice(BASE_PATH.length) || "/";

/** Forget this visitor's changes and start again with the original data. */
export async function resetDemo() {
  await ask({ job: "reset" });
  window.localStorage.clear();
  window.location.href = `${BASE_PATH}/`;
}

// Next.js asks for "/product/5/index.txt" when a link is followed. Answer with the page that was built.
if (DEMO && typeof window !== "undefined") {
  backend();
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const page = url.origin === window.location.origin && url.pathname.startsWith(BASE_PATH) ? builtPage(url.pathname.slice(BASE_PATH.length)) : null;
    if (!page) return original(input, init);
    const response = await original(`${BASE_PATH}${page.file}`, init);
    const text = (await response.text()).replaceAll(ANY_ID, page.id);
    const answer = new Response(text, { status: response.status, headers: { "content-type": response.headers.get("content-type") ?? "text/plain" } });
    return Object.defineProperty(answer, "url", { value: url.href });
  };
}
