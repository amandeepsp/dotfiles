/**
 * Visit Webpage Extension - local fetch + Mozilla Readability
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as crypto from "node:crypto";
import { spawn } from "node:child_process";
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_TEXT_LENGTH = 100_000;
const TIMEOUT = 60_000;

function tempFile(ext: string): string {
	const tmpdir = os.tmpdir();
	const name = `pi-visit-${crypto.randomUUID()}${ext}`;
	return path.join(tmpdir, name);
}

async function downloadImage(url: string, signal?: AbortSignal): Promise<string> {
	const res = await fetch(url, { signal });
	if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

	const contentType = res.headers.get("content-type")?.toLowerCase().split(";")[0] ?? "";
	const extMap: Record<string, string> = {
		"image/png": ".png",
		"image/jpeg": ".jpg",
		"image/gif": ".gif",
		"image/webp": ".webp",
	};
	if (!extMap[contentType]) throw new Error(`Unsupported image type: ${contentType}`);

	const contentLength = res.headers.get("content-length");
	if (contentLength && parseInt(contentLength, 10) > MAX_IMAGE_SIZE) {
		throw new Error(`Image too large: ${contentLength} bytes (max ${MAX_IMAGE_SIZE})`);
	}

	const buffer = Buffer.from(await res.arrayBuffer());
	if (buffer.length > MAX_IMAGE_SIZE) {
		throw new Error(`Image too large: ${buffer.length} bytes (max ${MAX_IMAGE_SIZE})`);
	}

	const filepath = tempFile(extMap[contentType]!);
	fs.writeFileSync(filepath, buffer);
	return filepath;
}

async function detectContentType(url: string, signal?: AbortSignal): Promise<string | null> {
	try {
		const res = await fetch(url, { method: "HEAD", signal });
		return res.headers.get("content-type")?.toLowerCase().split(";")[0] ?? null;
	} catch {
		return null;
	}
}

function isDocumentUrl(url: string, contentType: string | null): boolean {
	if (contentType) {
		const docTypes = [
			"application/pdf",
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			"application/vnd.openxmlformats-officedocument.presentationml.presentation",
			"application/msword",
			"application/vnd.ms-powerpoint",
		];
		if (docTypes.includes(contentType)) return true;
	}
	const lower = url.toLowerCase().split("?")[0]!;
	return lower.endsWith(".pdf") || lower.endsWith(".docx") || lower.endsWith(".pptx") || lower.endsWith(".doc") || lower.endsWith(".ppt");
}

async function convertWithMarkitdown(url: string, signal?: AbortSignal): Promise<string> {
	return new Promise((resolve, reject) => {
		const proc = spawn("uvx", ["--from", "markitdown[pdf]", "markitdown", url], {
			stdio: ["ignore", "pipe", "pipe"],
		});

		let stdout = "";
		let stderr = "";

		proc.stdout!.on("data", (data: Buffer) => {
			stdout += data.toString("utf8");
		});
		proc.stderr!.on("data", (data: Buffer) => {
			stderr += data.toString("utf8");
		});

		const abort = () => {
			try { proc.kill("SIGTERM"); } catch {}
		};
		signal?.addEventListener("abort", abort);

		proc.on("close", (code) => {
			signal?.removeEventListener("abort", abort);
			if (code !== 0) {
				reject(new Error(`markitdown exited ${code}: ${stderr || stdout}`));
			} else {
				const trimmed = stdout.trim();
				if (!trimmed) {
					reject(new Error("markitdown produced no output"));
				} else {
					resolve(trimmed);
				}
			}
		});

		proc.on("error", (err) => {
			signal?.removeEventListener("abort", abort);
			reject(err);
		});
	});
}

const turndown = new TurndownService({ headingStyle: "atx" });

async function fetchWithReadability(url: string, signal?: AbortSignal): Promise<string> {
	const res = await fetch(url, {
		headers: {
			"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
			"Accept": "text/html",
			"Accept-Language": "en-US,en;q=0.9",
		},
		signal,
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

	const html = await res.text();
	const { document } = parseHTML(html, url);

	const reader = new Readability(document);
	const article = reader.parse();
	if (!article) throw new Error("Readability could not parse page content");

	let text = article.title ? `# ${article.title}\n\n` : "";
	text += turndown.turndown(article.content);

	if (article.byline) text += `\n\n_— ${article.byline}_`;
	if (article.siteName) text += `\n\n_Source: ${article.siteName}_`;

	return text.trim();
}

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "visit_webpage",
		label: "Visit Webpage",
		description:
			"Fetch and extract readable content from a webpage as markdown, or download images to temp files. Use for reading articles, documentation, or following links from web search.",
		promptSnippet: "Fetch webpage content or download images",
		parameters: Type.Object({
			url: Type.String({ description: "URL to visit (must start with http:// or https://)" }),
		}),
		async execute(_toolCallId, params, signal) {
			const url = params.url;
			if (!url.startsWith("http://") && !url.startsWith("https://")) {
				return {
					content: [{ type: "text", text: "Error: URL must start with http:// or https://" }],
					isError: true,
				};
			}

			const contentType = await detectContentType(url, signal);

			// Image handling
			if (contentType?.startsWith("image/")) {
				try {
					const filepath = await downloadImage(url, signal);
					return {
						content: [{ type: "text", text: `Downloaded image: ${filepath}\n\nUse the read tool to view it.` }],
						details: { imagePath: filepath, contentType },
					};
				} catch (err) {
					return {
						content: [{ type: "text", text: `Error downloading image: ${err}` }],
						isError: true,
					};
				}
			}

			// Document conversion (PDF, DOCX, PPTX)
			if (isDocumentUrl(url, contentType)) {
				try {
					const content = await convertWithMarkitdown(url, signal);
					const text = content.length > MAX_TEXT_LENGTH
						? content.slice(0, MAX_TEXT_LENGTH) + "\n\n..._Content truncated_..."
						: content;
					return {
						content: [{ type: "text", text: `## Document: ${url}\n\n${text}` }],
						details: { converter: "markitdown" },
					};
				} catch (err) {
					return {
						content: [{ type: "text", text: `Error converting document: ${err}` }],
						isError: true,
					};
				}
			}

			// Webpage text extraction via local Readability
			try {
				let content = await fetchWithReadability(url, signal);
				if (content.length > MAX_TEXT_LENGTH) {
					content = content.slice(0, MAX_TEXT_LENGTH) + "\n\n..._Content truncated_...";
				}
				return {
					content: [{ type: "text", text: `## Content from ${url}\n\n${content}` }],
					details: { provider: "local-readability" },
				};
			} catch (err) {
				return {
					content: [{ type: "text", text: `Error fetching page: ${err}` }],
					isError: true,
				};
			}
		},
	});
}
