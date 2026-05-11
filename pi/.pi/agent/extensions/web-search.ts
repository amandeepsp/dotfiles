/**
 * Web Search Extension - Tavily API
 * No-credit-card free tier (1,000 calls/month).
 * Purpose-built for AI agents — returns clean, LLM-optimized results.
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "typebox";

interface TavilyResult {
	title: string;
	url: string;
	content: string;
	score: number;
}

interface TavilyResponse {
	query: string;
	results: TavilyResult[];
	answer?: string;
}

async function tavilySearch(
	query: string,
	numResults: number,
	includeAnswer: boolean,
	signal?: AbortSignal,
): Promise<string> {
	const apiKey = process.env.TAVILY_API_KEY;
	if (!apiKey) {
		throw new Error(
			"TAVILY_API_KEY environment variable is required. " +
			"Get a free key at https://tavily.com (no credit card required)"
		);
	}

	const res = await fetch("https://api.tavily.com/search", {
		method: "POST",
		signal,
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			api_key: apiKey,
			query,
			search_depth: "basic",
			max_results: Math.min(numResults, 20),
			include_answer: includeAnswer,
			include_raw_content: false,
		}),
	});

	if (!res.ok) {
		const text = await res.text();
		throw new Error(`Tavily HTTP ${res.status}: ${text.slice(0, 500)}`);
	}

	const data = (await res.json()) as TavilyResponse;

	if (!data.results?.length) return "No search results found.";

	const lines: string[] = [];

	if (data.answer) {
		lines.push("### Answer");
		lines.push(data.answer);
		lines.push("");
	}

	lines.push("### Sources");
	for (let i = 0; i < data.results.length; i++) {
		const r = data.results[i];
		lines.push(`${i + 1}. **${r.title}**`);
		lines.push(`   ${r.url}`);
		lines.push(`   ${r.content}`);
		lines.push("");
	}

	return lines.join("\n").trim();
}

export default function (pi: ExtensionAPI) {
	pi.registerTool({
		name: "web_search",
		label: "Web Search",
		description:
			"Search the web for information via Tavily API. Returns ranked results with titles, URLs, and concise content summaries. Use for finding documentation, facts, current information, or any web content.",
		promptSnippet: "Search the web for information",
		parameters: Type.Object({
			query: Type.String({ description: "Search query" }),
			num_results: Type.Optional(Type.Number({ description: "Number of results (default 5, max 20)" })),
			include_answer: Type.Optional(Type.Boolean({ description: "Include an AI-generated answer summary (default true)" })),
		}),
		async execute(_toolCallId, params, signal) {
			try {
				const raw = await tavilySearch(
					params.query,
					params.num_results ?? 5,
					params.include_answer ?? true,
					signal,
				);
				return {
					content: [{ type: "text", text: `## Search Results\n\n${raw}` }],
					details: { provider: "tavily" },
				};
			} catch (err: any) {
				return {
					content: [{ type: "text", text: `Search error: ${err.message}` }],
					isError: true,
				};
			}
		},
	});
}
