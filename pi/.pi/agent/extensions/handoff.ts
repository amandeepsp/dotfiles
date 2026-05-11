/**
 * Handoff extension - transfer context to a new focused session
 *
 * Usage:
 *   /handoff now implement this for teams as well
 *   /handoff -model anthropic/claude-haiku-4-5 check other places that need this fix
 */

import { complete, type Message } from "@mariozechner/pi-ai";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext, SessionEntry } from "@mariozechner/pi-coding-agent";
import { BorderedLoader, convertToLlm, serializeConversation } from "@mariozechner/pi-coding-agent";
import { Text } from "@mariozechner/pi-tui";
import { Type } from "typebox";

const HANDOFF_GLOBAL_KEY = Symbol.for("@pi/handoff-pending");
type ThinkingLevel = ReturnType<ExtensionAPI["getThinkingLevel"]>;
type HandoffSelection = { provider: string; modelId: string; thinkingLevel: ThinkingLevel };
type PendingHandoffGlobal = { prompt: string; options?: HandoffOptions; restore?: HandoffSelection } | null;

function getPendingHandoffGlobal(): PendingHandoffGlobal {
	return (globalThis as any)[HANDOFF_GLOBAL_KEY] ?? null;
}
function setPendingHandoffGlobal(data: PendingHandoffGlobal) {
	if (data) (globalThis as any)[HANDOFF_GLOBAL_KEY] = data;
	else delete (globalThis as any)[HANDOFF_GLOBAL_KEY];
}

const CONTEXT_SUMMARY_SYSTEM_PROMPT = `You are a context transfer assistant. Given a conversation history and the user's goal for a new thread, generate a focused prompt that:

1. Summarizes relevant context from the conversation (decisions made, approaches taken, key findings)
2. Lists any relevant files that were discussed or modified
3. Clearly states the next task based on the user's goal
4. Is self-contained - the new thread should be able to proceed without the old conversation

Format your response as a prompt the user can send to start the new thread. Be concise but include all necessary context. Do not include any preamble like "Here's the prompt" - just output the prompt itself.

Example output format:
## Context
We've been working on X. Key decisions:
- Decision 1
- Decision 2

Files involved:
- path/to/file1.ts
- path/to/file2.ts

## Task
[Clear description of what to do next based on user's goal]`;

async function generateContextSummary(
	model: any,
	apiKey: string | undefined,
	headers: Record<string, string> | undefined,
	messages: any[],
	goal: string,
	signal?: AbortSignal,
): Promise<string | null> {
	const conversationText = serializeConversation(convertToLlm(messages));
	const userMessage: Message = {
		role: "user",
		content: [{ type: "text", text: `## Conversation History\n\n${conversationText}\n\n## User's Goal for New Thread\n\n${goal}` }],
		timestamp: Date.now(),
	};
	const response = await complete(
		model,
		{ systemPrompt: CONTEXT_SUMMARY_SYSTEM_PROMPT, messages: [userMessage] },
		{ apiKey, headers, signal },
	);
	if (response.stopReason === "aborted") return null;
	return response.content
		.filter((c): c is { type: "text"; text: string } => c.type === "text")
		.map((c) => c.text)
		.join("\n");
}

type HandoffOptions = { model?: string };

async function restoreHandoffSelection(pi: ExtensionAPI, ctx: ExtensionContext, restore: HandoffSelection): Promise<void> {
	const model = ctx.modelRegistry.find(restore.provider, restore.modelId);
	if (!model) {
		ctx.hasUI && ctx.ui.notify(`Handoff: could not restore ${restore.provider}/${restore.modelId}; using current model`, "warning");
	} else {
		const ok = await pi.setModel(model);
		if (!ok && ctx.hasUI) ctx.ui.notify(`Handoff: no API key for ${restore.provider}/${restore.modelId}; using current model`, "warning");
	}
	pi.setThinkingLevel(restore.thinkingLevel);
}

async function applyHandoffOptions(pi: ExtensionAPI, ctx: ExtensionContext, options?: HandoffOptions): Promise<void> {
	if (!options?.model) return;
	const slashIdx = options.model.indexOf("/");
	if (slashIdx <= 0) {
		ctx.hasUI && ctx.ui.notify(`Handoff: invalid model format "${options.model}", expected provider/modelId`, "warning");
		return;
	}
	const provider = options.model.slice(0, slashIdx);
	const modelId = options.model.slice(slashIdx + 1);
	const model = ctx.modelRegistry.find(provider, modelId);
	if (model) await pi.setModel(model);
	else ctx.hasUI && ctx.ui.notify(`Handoff: unknown model ${options.model}`, "warning");
}

async function performHandoff(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	goal: string,
	pendingHandoff: { prompt: string; parentSession: string | undefined; options?: HandoffOptions } | null,
	setPendingHandoff: (v: { prompt: string; parentSession: string | undefined; options?: HandoffOptions } | null) => void,
	fromTool = false,
	options?: HandoffOptions,
): Promise<string | undefined> {
	if (!ctx.hasUI) return "Handoff requires interactive mode.";
	if (!ctx.model) return "No model selected.";

	const branch = ctx.sessionManager.getBranch();
	const messages = branch
		.filter((entry): entry is SessionEntry & { type: "message" } => entry.type === "message")
		.map((entry) => entry.message);
	if (messages.length === 0) return "No conversation to hand off.";

	const currentSessionFile = ctx.sessionManager.getSessionFile();

	const result = await ctx.ui.custom<string | null>((tui, theme, _kb, done) => {
		const loader = new BorderedLoader(tui, theme, `Generating handoff prompt...`);
		loader.onAbort = () => done(null);
		const doGenerate = async () => {
			const auth = await ctx.modelRegistry.getApiKeyAndHeaders(ctx.model!);
			if (!auth.ok) return null;
			return generateContextSummary(ctx.model!, auth.apiKey, auth.headers, messages, goal, loader.signal);
		};
		doGenerate().then(done).catch((err) => { console.error("Handoff generation failed:", err); done(null); });
		return loader;
	});

	if (result === null) return "Handoff cancelled.";

	const finalPrompt = currentSessionFile
		? `${goal}\n\n/skill:session-query\n\n**Parent session:** \`${currentSessionFile}\`\n\n${result}`
		: `${goal}\n\n${result}`;

	if (!fromTool && "newSession" in ctx) {
		const cmdCtx = ctx as ExtensionCommandContext;
		const restore = !options?.model && ctx.model
			? { provider: ctx.model.provider, modelId: ctx.model.id, thinkingLevel: pi.getThinkingLevel() }
			: undefined;
		setPendingHandoffGlobal({ prompt: finalPrompt, options, restore });
		const newSessionResult = await cmdCtx.newSession({ parentSession: currentSessionFile });
		if (newSessionResult.cancelled) { setPendingHandoffGlobal(null); return; }
	} else {
		setPendingHandoff({ prompt: finalPrompt, parentSession: currentSessionFile, options });
	}
	return undefined;
}

export default function (pi: ExtensionAPI) {
	let pendingHandoff: { prompt: string; parentSession: string | undefined; options?: HandoffOptions } | null = null;
	let handoffTimestamp: number | null = null;
	const setPendingHandoff = (v: typeof pendingHandoff) => { pendingHandoff = v; };

	pi.on("agent_end", (_event, ctx) => {
		if (!pendingHandoff) return;
		const { prompt, parentSession, options } = pendingHandoff;
		pendingHandoff = null;
		handoffTimestamp = Date.now();
		(ctx.sessionManager as any).newSession({ parentSession });
		setTimeout(async () => {
			await applyHandoffOptions(pi, ctx, options);
			pi.sendUserMessage(prompt);
		}, 0);
	});

	pi.on("context", (event) => {
		if (handoffTimestamp === null) return;
		const newMessages = event.messages.filter((m: any) => m.timestamp >= handoffTimestamp);
		if (newMessages.length > 0) return { messages: newMessages };
	});

	pi.on("session_start", async (event, ctx) => {
		handoffTimestamp = null;
		if (event.reason === "new") {
			const pending = getPendingHandoffGlobal();
			if (pending) {
				setPendingHandoffGlobal(null);
				if (pending.restore) await restoreHandoffSelection(pi, ctx, pending.restore);
				await applyHandoffOptions(pi, ctx, pending.options);
				pi.sendUserMessage(pending.prompt);
			}
		}
	});

	pi.registerCommand("handoff", {
		description: "Transfer context to a new focused session (-model <provider/id>)",
		handler: async (args, ctx) => {
			const options: HandoffOptions = {};
			let remaining = args;
			const modelMatch = remaining.match(/(?:^|\s)-model\s+(\S+)/);
			if (modelMatch) { options.model = modelMatch[1]; remaining = remaining.replace(modelMatch[0], " "); }
			const goal = remaining.trim();
			if (!goal) { ctx.ui.notify("Usage: /handoff [-model <provider/id>] <goal>", "error"); return; }
			const error = await performHandoff(pi, ctx, goal, pendingHandoff, setPendingHandoff, false, options.model ? options : undefined);
			if (error) ctx.ui.notify(error, "error");
		},
	});

	pi.registerTool({
		name: "handoff",
		label: "Handoff",
		description: "Transfer context to a new focused session. ONLY use this when the user explicitly asks for a handoff.",
		parameters: Type.Object({
			goal: Type.String({ description: "The goal/task for the new session" }),
			model: Type.Optional(Type.String({ description: "Model to start the new session with, as provider/modelId" })),
		}),
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			const options: HandoffOptions = {};
			if (params.model) options.model = params.model;
			const error = await performHandoff(pi, ctx, params.goal, pendingHandoff, setPendingHandoff, true, options.model ? options : undefined);
			return { content: [{ type: "text", text: error ?? "Handoff initiated. The session will switch after the current turn completes." }] };
		},
		renderCall(args, theme) {
			const parts: string[] = [];
			const goal = (args.goal as string) ?? "";
			const goalLines = goal.split("\n");
			const truncatedGoal = goalLines.length > 5
				? goalLines.slice(0, 5).join("\n") + "\n" + theme.fg("dim", `… (${goalLines.length - 5} more lines)`)
				: goal;
			parts.push(theme.fg("toolTitle", theme.bold("Handoff ")));
			if (args.model) parts.push(theme.fg("accent", `-model ${args.model} `));
			parts.push(theme.fg("muted", truncatedGoal));
			return new Text(parts.join(""), 0, 0);
		},
	});
}
