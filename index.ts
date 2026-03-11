/**
 * Context View Extension
 *
 * Displays a visual context usage widget showing token consumption
 * broken down by category with a colored grid visualization.
 *
 * Features:
 * - Visual grid showing proportional context usage
 * - Per-category token breakdown (system prompt, tools, memory, skills, messages)
 * - Free space and autocompact buffer indicators
 * - Auto-updates after turns, compaction, model changes
 * - Toggle with /context command
 */

import type { ExtensionAPI, ExtensionContext, ThemeColor } from "@mariozechner/pi-coding-agent";

// ── Helpers ──────────────────────────────────────────────────

/** Rough token estimate for a plain string (chars / 4). */
function estimateStringTokens(s: string): number {
	return Math.ceil(s.length / 4);
}

/** Format token count: "1.2k", "243", etc. */
function fmtTokens(n: number): string {
	if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
	return `${n}`;
}

/** Format percentage with one decimal. */
function fmtPct(n: number): string {
	return `${n.toFixed(1)}%`;
}

// ── Category estimation ──────────────────────────────────────

interface CategoryBreakdown {
	systemPrompt: number;
	systemTools: number;
	customAgents: number;
	memoryFiles: number;
	skills: number;
	messages: number;
	freeSpace: number;
	autocompactBuffer: number;
	totalUsed: number;
	contextWindow: number;
}

/**
 * Estimate category breakdown from available context data.
 *
 * Since the API only gives us total tokens and context window, we parse
 * the system prompt to estimate sub-categories, and derive message tokens
 * from the difference.
 */
function estimateCategories(ctx: ExtensionContext): CategoryBreakdown | null {
	const usage = ctx.getContextUsage();
	if (!usage || usage.tokens === null) return null;

	const totalUsed = usage.tokens;
	const contextWindow = usage.contextWindow;

	// Get system prompt and estimate its components
	const systemPrompt = ctx.getSystemPrompt();

	// Heuristic: split system prompt into sections by detecting headers
	let systemPromptTokens = 0;
	let systemToolsTokens = 0;
	let customAgentsTokens = 0;
	let memoryTokens = 0;
	let skillsTokens = 0;

	if (systemPrompt) {
		const lines = systemPrompt.split("\n");
		let currentSection = "prompt";

		for (const line of lines) {
			const lower = line.toLowerCase().trim();

			// Detect section boundaries from pi system prompt structure
			if (
				lower.startsWith("available tools") ||
				lower.startsWith("## tools") ||
				lower.includes("tools you can use")
			) {
				currentSection = "tools";
			} else if (
				lower.startsWith("custom agent") ||
				lower.startsWith("## agent") ||
				lower.includes("custom tools")
			) {
				currentSection = "agents";
			} else if (
				lower.startsWith("memory") ||
				lower.includes("memory file") ||
				lower.includes(".pi/memory") ||
				lower.includes("pi-memory")
			) {
				currentSection = "memory";
			} else if (
				lower.startsWith("skill") ||
				lower.includes("skill:") ||
				lower.startsWith("## skill")
			) {
				currentSection = "skills";
			}

			const lineTokens = estimateStringTokens(line);

			switch (currentSection) {
				case "tools":
					systemToolsTokens += lineTokens;
					break;
				case "agents":
					customAgentsTokens += lineTokens;
					break;
				case "memory":
					memoryTokens += lineTokens;
					break;
				case "skills":
					skillsTokens += lineTokens;
					break;
				default:
					systemPromptTokens += lineTokens;
					break;
			}
		}
	}

	// Autocompact buffer: ~16.5% of context window
	const autocompactBuffer = Math.round(contextWindow * 0.165);

	// Total system overhead
	const systemTotal = systemPromptTokens + systemToolsTokens + customAgentsTokens + memoryTokens + skillsTokens;

	// Messages = total used minus system overhead
	const messageTokens = Math.max(0, totalUsed - systemTotal);

	// Free space = context window - used - autocompact buffer
	const freeSpace = Math.max(0, contextWindow - totalUsed - autocompactBuffer);

	return {
		systemPrompt: systemPromptTokens,
		systemTools: systemToolsTokens,
		customAgents: customAgentsTokens,
		memoryFiles: memoryTokens,
		skills: skillsTokens,
		messages: messageTokens,
		freeSpace,
		autocompactBuffer,
		totalUsed,
		contextWindow,
	};
}

// ── Visual grid builder ──────────────────────────────────────

const GRID_COLS = 10;
const GRID_ROWS = 10;
const TOTAL_CELLS = GRID_COLS * GRID_ROWS;

type CellKind = "systemPrompt" | "systemTools" | "customAgents" | "memoryFiles" | "skills" | "messages" | "free" | "autocompact";

function buildGrid(bd: CategoryBreakdown): CellKind[] {
	const total = bd.contextWindow;
	const cells: CellKind[] = [];

	const categories: { tokens: number; kind: CellKind }[] = [
		{ tokens: bd.systemPrompt, kind: "systemPrompt" },
		{ tokens: bd.systemTools, kind: "systemTools" },
		{ tokens: bd.customAgents, kind: "customAgents" },
		{ tokens: bd.memoryFiles, kind: "memoryFiles" },
		{ tokens: bd.skills, kind: "skills" },
		{ tokens: bd.messages, kind: "messages" },
		{ tokens: bd.freeSpace, kind: "free" },
		{ tokens: bd.autocompactBuffer, kind: "autocompact" },
	];

	let remaining = TOTAL_CELLS;
	for (const cat of categories) {
		const proportion = total > 0 ? cat.tokens / total : 0;
		let count = Math.round(proportion * TOTAL_CELLS);
		count = Math.min(count, remaining);
		for (let i = 0; i < count; i++) {
			cells.push(cat.kind);
		}
		remaining -= count;
	}

	// Fill any remaining with free
	while (cells.length < TOTAL_CELLS) {
		cells.push("free");
	}

	return cells.slice(0, TOTAL_CELLS);
}

// ── Cell rendering ───────────────────────────────────────────

function renderCell(kind: CellKind, theme: any): string {
	switch (kind) {
		case "systemPrompt":
			return theme.fg("warning", "●");
		case "systemTools":
			return theme.fg("accent", "●");
		case "customAgents":
			return theme.fg("mdLink", "●");
		case "memoryFiles":
			return theme.fg("error", "●");
		case "skills":
			return theme.fg("syntaxKeyword", "●");
		case "messages":
			return theme.fg("success", "●");
		case "free":
			return theme.fg("dim", "□");
		case "autocompact":
			return theme.fg("muted", "⊠");
		default:
			return theme.fg("dim", "·");
	}
}

// ── Category line rendering ──────────────────────────────────

interface CategoryDisplay {
	colorFn: string; // theme.fg color name
	icon: string;
	label: string;
	tokens: number;
	contextWindow: number;
}

function getCategoryDisplays(bd: CategoryBreakdown): CategoryDisplay[] {
	return [
		{ colorFn: "warning", icon: "●", label: "System prompt", tokens: bd.systemPrompt, contextWindow: bd.contextWindow },
		{ colorFn: "accent", icon: "●", label: "System tools", tokens: bd.systemTools, contextWindow: bd.contextWindow },
		{ colorFn: "mdLink", icon: "●", label: "Custom agents", tokens: bd.customAgents, contextWindow: bd.contextWindow },
		{ colorFn: "error", icon: "●", label: "Memory files", tokens: bd.memoryFiles, contextWindow: bd.contextWindow },
		{ colorFn: "syntaxKeyword", icon: "●", label: "Skills", tokens: bd.skills, contextWindow: bd.contextWindow },
		{ colorFn: "success", icon: "●", label: "Messages", tokens: bd.messages, contextWindow: bd.contextWindow },
		{ colorFn: "dim", icon: "□", label: "Free space", tokens: bd.freeSpace, contextWindow: bd.contextWindow },
		{ colorFn: "muted", icon: "⊠", label: "Autocompact buffer", tokens: bd.autocompactBuffer, contextWindow: bd.contextWindow },
	];
}

// ── Widget rendering ─────────────────────────────────────────

function renderWidget(ctx: ExtensionContext): string[] | undefined {
	const theme = ctx.ui.theme;
	const bd = estimateCategories(ctx);
	if (!bd) return undefined;

	const usage = ctx.getContextUsage();
	if (!usage) return undefined;

	const lines: string[] = [];

	// ── Title line ──
	lines.push(theme.fg("border", "└ ") + theme.bold("Context Usage"));

	// ── Build grid cells ──
	const grid = buildGrid(bd);

	const gridRows: string[] = [""];
	for (let row = 0; row < GRID_ROWS; row++) {
		let rowStr = "  ";
		for (let col = 0; col < GRID_COLS; col++) {
			const kind = grid[row * GRID_COLS + col];
			rowStr += renderCell(kind, theme) + " ";
		}
		gridRows.push(rowStr);
	}

	// ── Right panel: model info + category breakdown ──
	const modelId = ctx.model?.id ?? "unknown";
	const pct = usage.percent !== null ? `(${fmtPct(usage.percent)})` : "";
	const tokenInfo = `${fmtTokens(bd.totalUsed)}/${fmtTokens(bd.contextWindow)} tokens ${pct}`;

	const rightLines: string[] = [];
	rightLines.push(
		`    ${theme.bold(modelId)} ${theme.fg("dim", "·")} ${theme.fg("dim", tokenInfo)}`
	);
	rightLines.push("");
	rightLines.push(`    ${theme.italic(theme.fg("muted", "Estimated usage by category"))}`);

	const categories = getCategoryDisplays(bd);
	for (const cat of categories) {
		const pctVal = cat.contextWindow > 0 ? (cat.tokens / cat.contextWindow) * 100 : 0;
		const icon = theme.fg(cat.colorFn as ThemeColor, cat.icon);
		rightLines.push(
			`    ${icon} ${theme.bold(`${cat.label}:`)} ${fmtTokens(cat.tokens)} tokens (${fmtPct(pctVal)})`
		);
	}

	// ── Combine grid (left) + info (right) side by side ──
	const maxRows = Math.max(gridRows.length, rightLines.length);
	for (let i = 0; i < maxRows; i++) {
		const left = i < gridRows.length ? gridRows[i] : "";
		const right = i < rightLines.length ? rightLines[i] : "";
		lines.push(left + right);
	}

	return lines;
}

// ── Extension entry point ────────────────────────────────────

export default function contextViewExtension(pi: ExtensionAPI) {
	let enabled = true;

	function updateWidget(ctx: ExtensionContext) {
		if (!ctx.hasUI || !enabled) {
			ctx.ui.setWidget("context-view", undefined);
			return;
		}

		ctx.ui.setWidget("context-view", (_tui, theme) => {
			const widgetLines = renderWidget(ctx);
			return {
				render: () => widgetLines ?? [theme.fg("dim", "  Context data not yet available")],
				invalidate: () => {},
			};
		}, { placement: "belowEditor" });
	}

	// Toggle command
	pi.registerCommand("context", {
		description: "Toggle context usage viewer",
		handler: async (_args, ctx) => {
			enabled = !enabled;
			updateWidget(ctx);
			ctx.ui.notify(enabled ? "Context viewer enabled" : "Context viewer disabled", "info");
		},
	});

	// Update on key lifecycle events
	pi.on("session_start", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("session_switch", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("model_select", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("turn_end", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("message_end", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("agent_end", async (_event, ctx) => {
		updateWidget(ctx);
	});

	pi.on("session_compact", async (_event, ctx) => {
		updateWidget(ctx);
	});
}
