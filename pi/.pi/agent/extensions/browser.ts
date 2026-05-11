/**
 * Chromium CDP Browser Extension — Generic Chrome DevTools Protocol automation
 * for pi. Works with Brave, Chrome, Edge, or any Chromium-based browser.
 * Zero external dependencies (uses native WebSocket + fetch).
 *
 * Tools are loaded on-demand: only browser_connect is registered at startup.
 * The operational toolkit registers dynamically after a successful CDP connection.
 *
 * Start your Chromium browser with CDP before connecting, e.g.:
 *   /Applications/Brave\ Browser.app/Contents/MacOS/Brave\ Browser --remote-debugging-port=9222
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/* -------------------------------------------------------------------------- */
/*  CDP Client                                                                */
/* -------------------------------------------------------------------------- */

interface CDPMessage {
	id?: number;
	method?: string;
	params?: any;
	result?: any;
	error?: { code: number; message: string };
}

class CDPClient {
	private ws!: WebSocket;
	private id = 0;
	private pending = new Map<
		number,
		{ resolve: (v: any) => void; reject: (e: any) => void }
	>();
	private eventHandlers = new Map<string, ((params: any) => void)[]>();
	private closed = false;

	constructor(wsUrl: string) {
		const WS = (globalThis as any).WebSocket;
		if (!WS) throw new Error("WebSocket not available (Node 22+ required)");
		this.ws = new WS(wsUrl, { maxPayload: 50 * 1024 * 1024 });
		this.ws.onmessage = (ev: any) => this.onMessage(ev.data as string);
		this.ws.onerror = (err: any) => this.rejectAll(err);
		this.ws.onclose = () => {
			this.closed = true;
			this.rejectAll(new Error("CDP connection closed"));
		};
	}

	waitOpen(): Promise<void> {
		return new Promise((resolve, reject) => {
			if (this.ws.readyState === 1) return resolve();
			const timer = setTimeout(() => reject(new Error("CDP connect timeout")), 5000);
			this.ws.onopen = () => {
				clearTimeout(timer);
				resolve();
			};
		});
	}

	send(method: string, params?: any): Promise<any> {
		if (this.closed) return Promise.reject(new Error("CDP client is closed"));
		const id = ++this.id;
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.ws.send(JSON.stringify({ id, method, params }));
		});
	}

	on(event: string, handler: (params: any) => void) {
		if (!this.eventHandlers.has(event)) this.eventHandlers.set(event, []);
		this.eventHandlers.get(event)!.push(handler);
	}

	once(event: string): Promise<any> {
		return new Promise((resolve) => {
			const handler = (params: any) => {
				const list = this.eventHandlers.get(event) ?? [];
				this.eventHandlers.set(
					event,
					list.filter((h) => h !== handler)
				);
				resolve(params);
			};
			this.on(event, handler);
		});
	}

	close() {
		this.closed = true;
		this.rejectAll(new Error("CDP client closed by extension"));
		try {
			this.ws.close();
		} catch {}
	}

	private onMessage(data: string) {
		try {
			const msg: CDPMessage = JSON.parse(data);
			if (msg.method && this.eventHandlers.has(msg.method)) {
				this.eventHandlers.get(msg.method)!.forEach((h) => h(msg.params));
			}
			if (msg.id && this.pending.has(msg.id)) {
				const p = this.pending.get(msg.id)!;
				this.pending.delete(msg.id);
				if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.code})`));
				else p.resolve(msg.result);
			}
		} catch {}
	}

	private rejectAll(reason: any) {
		for (const p of this.pending.values()) p.reject(reason);
		this.pending.clear();
	}
}

/* -------------------------------------------------------------------------- */
/*  State                                                                     */
/* -------------------------------------------------------------------------- */

let cdp: CDPClient | null = null;
let cdpHttpUrl = process.env.BROWSER_CDP_URL || "http://localhost:9222";
let connected = false;
const registeredBrowserTools = new Set<string>();

function ensureConnected(): CDPClient {
	if (!cdp || !connected) throw new Error("Browser not connected. Call browser_connect first.");
	return cdp;
}

/* -------------------------------------------------------------------------- */
/*  CDP Helpers                                                               */
/* -------------------------------------------------------------------------- */

async function fetchJson(url: string, timeout = 3000): Promise<any> {
	const controller = new AbortController();
	const t = setTimeout(() => controller.abort(), timeout);
	try {
		const res = await fetch(url, { signal: controller.signal });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return await res.json();
	} finally {
		clearTimeout(t);
	}
}

async function findTab(): Promise<{ id: string; url: string; title: string; webSocketDebuggerUrl: string }> {
	const tabs = await fetchJson(`${cdpHttpUrl}/json/list`);
	if (!Array.isArray(tabs) || tabs.length === 0) throw new Error("No tabs found in browser");
	// Prefer the first non-extension tab with a real URL
	const tab = tabs.find((t: any) => t.type === "page" && !t.url?.startsWith("chrome-extension://")) || tabs[0];
	return tab;
}

async function connectToTab(tab: any): Promise<CDPClient> {
	const client = new CDPClient(tab.webSocketDebuggerUrl);
	await client.waitOpen();
	await client.send("Page.enable");
	await client.send("Runtime.enable");
	await client.send("DOM.enable");
	return client;
}

function tempFile(ext: string): string {
	return path.join(os.tmpdir(), `pi-browser-${Date.now()}${ext}`);
}

/* -------------------------------------------------------------------------- */
/*  Snapshot Script (injected into page)                                      */
/* -------------------------------------------------------------------------- */

const SNAPSHOT_SCRIPT = `
(function() {
  const interactive = [];
  let ref = 1;

  function visible(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top < window.innerHeight + 100 && r.bottom > -100;
  }

  const seen = new Set();
  const selectors = 'a, button, input, textarea, select, [role="button"], [role="link"], [onclick]';
  document.querySelectorAll(selectors).forEach(el => {
    if (seen.has(el) || !visible(el)) return;
    seen.add(el);
    const id = ref++;
    el.setAttribute('data-pi-ref', String(id));
    const item = { ref: id, tag: el.tagName.toLowerCase() };
    const text = (el.innerText || el.value || el.placeholder || el.title || el.alt || '').trim().slice(0, 120);
    if (text) item.text = text;
    if (el.href) item.href = el.href;
    if (el.type) item.type = el.type;
    if (el.placeholder) item.placeholder = el.placeholder;
    interactive.push(item);
  });

  // Readable text extraction
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, iframe, svg').forEach(e => e.remove());
  const lines = clone.innerText.split('\\n').map(l => l.trim()).filter(l => l.length > 0);
  const text = lines.join('\\n').slice(0, 12000);

  return {
    title: document.title,
    url: location.href,
    text,
    interactive: interactive.slice(0, 60)
  };
})()
`;

/* -------------------------------------------------------------------------- */
/*  Browser Operations                                                        */
/* -------------------------------------------------------------------------- */

async function browserNavigate(url: string): Promise<string> {
	const client = ensureConnected();
	const nav = client.send("Page.navigate", { url });
	const loaded = client.once("Page.loadEventFired");
	await Promise.race([
		loaded,
		new Promise((_, reject) => setTimeout(() => reject(new Error("Navigation timeout (30s)")), 30000)),
	]);
	// Give JS a moment to settle
	await new Promise((r) => setTimeout(r, 500));
	return `Navigated to ${url}`;
}

async function browserSnapshot(): Promise<string> {
	const client = ensureConnected();
	const { result } = await client.send("Runtime.evaluate", {
		expression: SNAPSHOT_SCRIPT,
		returnByValue: true,
	});
	const data = result?.value || {};
	const lines: string[] = [];
	lines.push(`# ${data.title || "Untitled"}`);
	lines.push(`URL: ${data.url || "unknown"}`);
	lines.push("");
	if (data.text) {
		lines.push("## Content");
		lines.push(data.text);
		lines.push("");
	}
	if (data.interactive?.length) {
		lines.push("## Interactive Elements");
		for (const el of data.interactive) {
			let s = `[${el.ref}] <${el.tag}>`;
			if (el.text) s += ` ${el.text}`;
			if (el.href) s += ` → ${el.href}`;
			if (el.type) s += ` (type=${el.type})`;
			if (el.placeholder) s += ` placeholder="${el.placeholder}"`;
			lines.push(s);
		}
		lines.push("");
		lines.push("Use browser_click(ref) or browser_type(ref, text) to interact.");
	}
	return lines.join("\n");
}

async function getElementCenter(ref: number): Promise<{ x: number; y: number }> {
	const client = ensureConnected();
	const { result } = await client.send("Runtime.evaluate", {
		expression: `
      (function() {
        const el = document.querySelector('[data-pi-ref="${ref}"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width/2, y: r.top + r.height/2 };
      })()
    `,
		returnByValue: true,
	});
	const pt = result?.value;
	if (!pt) throw new Error(`Element with ref ${ref} not found. Run browser_snapshot first.`);
	return pt;
}

async function browserClick(ref: number): Promise<string> {
	const client = ensureConnected();
	const { x, y } = await getElementCenter(ref);
	await client.send("Input.dispatchMouseEvent", {
		type: "mousePressed",
		x,
		y,
		button: "left",
		clickCount: 1,
	});
	await client.send("Input.dispatchMouseEvent", {
		type: "mouseReleased",
		x,
		y,
		button: "left",
		clickCount: 1,
	});
	await new Promise((r) => setTimeout(r, 300));
	return `Clicked element [${ref}] at (${Math.round(x)}, ${Math.round(y)})`;
}

async function browserType(ref: number, text: string, submit = false): Promise<string> {
	const client = ensureConnected();
	// Focus element via click
	await browserClick(ref);
	await new Promise((r) => setTimeout(r, 100));

	// Use Input.insertText for reliable typing
	await client.send("Input.insertText", { text });

	if (submit) {
		await client.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" });
		await client.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter" });
	}

	// Dispatch input/change events for frameworks
	await client.send("Runtime.evaluate", {
		expression: `
      (function() {
        const el = document.querySelector('[data-pi-ref="${ref}"]');
        if (el) {
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `,
	});

	return `Typed "${text}" into element [${ref}]${submit ? " and submitted" : ""}`;
}

async function browserScroll(direction: "up" | "down"): Promise<string> {
	const client = ensureConnected();
	const delta = direction === "down" ? 500 : -500;
	await client.send("Runtime.evaluate", {
		expression: `window.scrollBy(0, ${delta})`,
	});
	return `Scrolled ${direction}`;
}

async function browserScreenshot(): Promise<string> {
	const client = ensureConnected();
	const { data } = await client.send("Page.captureScreenshot", { format: "png" });
	if (!data) throw new Error("Screenshot failed");
	const filepath = tempFile(".png");
	fs.writeFileSync(filepath, Buffer.from(data, "base64"));
	return `Screenshot saved: ${filepath}\n\nUse the read tool to view it.`;
}

async function browserClose(): Promise<string> {
	if (cdp) {
		cdp.close();
		cdp = null;
	}
	connected = false;
	return "Browser connection closed.";
}

/* -------------------------------------------------------------------------- */
/*  Tool Definitions                                                          */
/* -------------------------------------------------------------------------- */

const BROWSER_TOOL_NAMES = [
	"browser_navigate",
	"browser_snapshot",
	"browser_click",
	"browser_type",
	"browser_scroll",
	"browser_screenshot",
	"browser_close",
];

function registerBrowserTools(pi: ExtensionAPI) {
	for (const name of BROWSER_TOOL_NAMES) {
		if (registeredBrowserTools.has(name)) continue;
		registeredBrowserTools.add(name);

		switch (name) {
			case "browser_navigate":
				pi.registerTool({
					name: "browser_navigate",
					label: (p) => `Navigate: ${p.url}`,
					description:
						"Navigate the browser to a URL. Use this to open web pages for testing, scraping, or verification.",
					parameters: Type.Object({
						url: Type.String({ description: "URL to navigate to" }),
					}),
					async execute(_id, params) {
						const text = await browserNavigate(params.url);
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_snapshot":
				pi.registerTool({
					name: "browser_snapshot",
					label: "Browser Snapshot",
					description:
						"Capture a text snapshot of the current page including interactive elements tagged with numeric refs. Use this after navigation to understand the page structure. Call before click or type.",
					parameters: Type.Object({}),
					async execute() {
						const text = await browserSnapshot();
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_click":
				pi.registerTool({
					name: "browser_click",
					label: (p) => `Click [${p.ref}]`,
					description: "Click an interactive element by its ref number from browser_snapshot.",
					parameters: Type.Object({
						ref: Type.Number({ description: "Element ref number from snapshot" }),
					}),
					async execute(_id, params) {
						const text = await browserClick(params.ref);
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_type":
				pi.registerTool({
					name: "browser_type",
					label: (p) => `Type [${p.ref}]`,
					description:
						"Type text into an input element by its ref number from browser_snapshot. Optionally press Enter after typing.",
					parameters: Type.Object({
						ref: Type.Number({ description: "Element ref number from snapshot" }),
						text: Type.String({ description: "Text to type" }),
						submit: Type.Optional(Type.Boolean({ description: "Press Enter after typing", default: false })),
					}),
					async execute(_id, params) {
						const text = await browserType(params.ref, params.text, params.submit);
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_scroll":
				pi.registerTool({
					name: "browser_scroll",
					label: (p) => `Scroll ${p.direction}`,
					description: "Scroll the page up or down.",
					parameters: Type.Object({
						direction: Type.String({ description: "'up' or 'down'" }),
					}),
					async execute(_id, params) {
						const text = await browserScroll(params.direction as "up" | "down");
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_screenshot":
				pi.registerTool({
					name: "browser_screenshot",
					label: "Screenshot",
					description:
						"Capture a PNG screenshot of the current page. Returns the file path. Use the read tool to view the image.",
					parameters: Type.Object({}),
					async execute() {
						const text = await browserScreenshot();
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;

			case "browser_close":
				pi.registerTool({
					name: "browser_close",
					label: "Close Browser",
					description: "Close the browser connection.",
					parameters: Type.Object({}),
					async execute() {
						const text = await browserClose();
						return { content: [{ type: "text", text }], details: {} };
					},
				});
				break;
		}
	}
}

/* -------------------------------------------------------------------------- */
/*  Connect Logic                                                             */
/* -------------------------------------------------------------------------- */

async function tryAutoLaunch(): Promise<boolean> {
	// Default paths for common Chromium browsers. Override with BROWSER_PATH env var.
	const browserPath =
		process.env.BROWSER_PATH ||
		(process.platform === "darwin"
			? "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"
			: process.platform === "win32"
			? "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe"
			: "/usr/bin/brave");

	if (!fs.existsSync(browserPath)) return false;

	try {
		const { spawn } = await import("node:child_process");
		const proc = spawn(browserPath, ["--remote-debugging-port=9222", "--no-first-run", "--no-default-browser-check"], {
			detached: true,
			stdio: "ignore",
		});
		proc.unref();
		// Wait a few seconds for the browser to start
		await new Promise((r) => setTimeout(r, 3500));
		return true;
	} catch {
		return false;
	}
}

async function browserConnect(opts?: { launch?: boolean; cdpUrl?: string }): Promise<string> {
	if (connected && cdp) return "Already connected to browser.";

	if (opts?.cdpUrl) cdpHttpUrl = opts.cdpUrl;

	// Check if CDP is reachable
	let tabs: any;
	try {
		tabs = await fetchJson(`${cdpHttpUrl}/json/list`, 2000);
	} catch {
		if (opts?.launch) {
			const launched = await tryAutoLaunch();
			if (!launched) throw new Error("Chromium browser not found at default path. Set BROWSER_PATH env var.");
			tabs = await fetchJson(`${cdpHttpUrl}/json/list`, 4000);
		} else {
			throw new Error(
				`Browser CDP not available at ${cdpHttpUrl}.\n\n` +
					`Start your Chromium browser with:\n` +
					`  /Applications/Brave\\ Browser.app/Contents/MacOS/Brave\\ Browser --remote-debugging-port=9222\n\n` +
					`Or set BROWSER_CDP_URL env var, or pass launch=true.`
			);
		}
	}

	const tab = tabs.find((t: any) => t.type === "page" && !t.url?.startsWith("chrome-extension://")) || tabs[0];
	cdp = await connectToTab(tab);
	connected = true;

	return `Connected to browser. Tab: ${tab.title || tab.url || "unknown"}`;
}

/* -------------------------------------------------------------------------- */
/*  Extension Entrypoint                                                      */
/* -------------------------------------------------------------------------- */

export default function (pi: ExtensionAPI) {
	// Register the connect tool (always available)
	pi.registerTool({
		name: "browser_connect",
		label: "Connect Browser",
		description:
			"Connect to a Chromium browser (Brave, Chrome, Edge, etc.) via Chrome DevTools Protocol. Must be called before any other browser tool. Auto-launches the browser if launch=true and BROWSER_PATH is set.",
		parameters: Type.Object({
			launch: Type.Optional(Type.Boolean({ description: "Auto-launch browser if not running", default: false })),
			cdpUrl: Type.Optional(Type.String({ description: "Override CDP URL (default: http://localhost:9222)" })),
		}),
		async execute(_id, params, _signal, onUpdate, ctx) {
			onUpdate?.({ content: [{ type: "text", text: "Connecting to browser..." }], details: { status: "loading" } });
			const text = await browserConnect(params);
			// Dynamically register the operational toolkit on first connect
			registerBrowserTools(pi);
			// Notify user in TUI
			if (ctx.hasUI) ctx.ui.notify("Browser tools activated", "success");
			return { content: [{ type: "text", text }], details: { connected: true } };
		},
	});

	// Manual command for users who prefer slash commands
	pi.registerCommand("browser", {
		description: "Connect to Chromium browser CDP. Usage: /browser [launch]",
		handler: async (args, ctx) => {
			const launch = args.trim() === "launch";
			try {
				const text = await browserConnect({ launch });
				registerBrowserTools(pi);
				ctx.ui.notify("Browser tools activated", "success");
				ctx.ui.notify(text, "info");
			} catch (err: any) {
				ctx.ui.notify(err.message, "error");
			}
		},
	});

	// Cleanup on shutdown
	pi.on("session_shutdown", async () => {
		if (cdp) {
			cdp.close();
			cdp = null;
			connected = false;
		}
	});
}
