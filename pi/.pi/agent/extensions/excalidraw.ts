/**
 * Excalidraw Extension for pi
 *
 * Provides tools and commands to create and open Excalidraw diagrams.
 *
 * Usage:
 *   - The LLM can call `create_excalidraw` to generate .excalidraw files
 *   - Use `/excalidraw open <file>` to open a diagram in your default app
 *   - Use `/excalidraw new <file>` to create a blank diagram
 */

import type { ExtensionAPI, ExtensionContext } from "@mariozechner/pi-coding-agent";
import { StringEnum } from "@mariozechner/pi-ai";
import { Type } from "typebox";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ExcalidrawNode {
  id: string;
  type: "rectangle" | "ellipse" | "diamond" | "text";
  x: number;
  y: number;
  width?: number;
  height?: number;
  text?: string;
  backgroundColor?: string;
  strokeColor?: string;
  fillStyle?: "hachure" | "cross-hatch" | "solid" | "zigzag";
  strokeWidth?: number;
  fontSize?: number;
}

interface ExcalidrawEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  strokeColor?: string;
  strokeWidth?: number;
  startArrowhead?: "arrow" | "circle" | "bar" | null;
  endArrowhead?: "arrow" | "circle" | "bar" | null;
}

interface ExcalidrawFile {
  type: "excalidraw";
  version: 2;
  source: string;
  elements: unknown[];
  appState: Record<string, unknown>;
  files?: Record<string, unknown>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}`;
}

function wrapElements(elements: unknown[]): ExcalidrawFile {
  return {
    type: "excalidraw",
    version: 2,
    source: "https://excalidraw.com",
    elements,
    appState: {
      gridSize: 20,
      viewBackgroundColor: "#ffffff",
    },
  };
}

function buildRawElements(nodes: ExcalidrawNode[], edges: ExcalidrawEdge[]): unknown[] {
  const nodeMap = new Map<string, ExcalidrawNode>();
  const elements: unknown[] = [];

  // Create node elements
  for (const node of nodes) {
    nodeMap.set(node.id, node);

    const base: Record<string, unknown> = {
      id: node.id,
      type: node.type,
      x: node.x,
      y: node.y,
      version: 1,
      versionNonce: Math.floor(Math.random() * 1e9),
      isDeleted: false,
      angle: 0,
      strokeColor: node.strokeColor ?? "#1e1e1e",
      backgroundColor: node.backgroundColor ?? "transparent",
      fillStyle: node.fillStyle ?? "solid",
      strokeWidth: node.strokeWidth ?? 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: { type: 3 },
      boundElements: [],
      updated: Date.now(),
      link: null,
      locked: false,
    };

    if (node.type === "text") {
      base.text = node.text ?? "";
      base.fontSize = node.fontSize ?? 20;
      base.fontFamily = 1;
      base.textAlign = "center";
      base.verticalAlign = "middle";
      base.containerId = null;
      base.originalText = node.text ?? "";
      base.lineHeight = 1.25;
      base.baseline = 18;
      if (node.width) base.width = node.width;
      if (node.height) base.height = node.height;
    } else {
      base.width = node.width ?? 150;
      base.height = node.height ?? 100;
      if (node.text) {
        base.label = {
          text: node.text,
          fontSize: node.fontSize ?? 16,
          fontFamily: 1,
          textAlign: "center",
          verticalAlign: "middle",
        };
      }
    }

    elements.push(base);
  }

  // Create edge elements
  for (const edge of edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);

    if (!fromNode || !toNode) continue;

    const fromX = fromNode.x + (fromNode.width ?? 150) / 2;
    const fromY = fromNode.y + (fromNode.height ?? 100) / 2;
    const toX = toNode.x + (toNode.width ?? 150) / 2;
    const toY = toNode.y + (toNode.height ?? 100) / 2;

    const arrow: Record<string, unknown> = {
      id: edge.id,
      type: "arrow",
      x: Math.min(fromX, toX),
      y: Math.min(fromY, toY),
      width: Math.abs(toX - fromX),
      height: Math.abs(toY - fromY),
      version: 1,
      versionNonce: Math.floor(Math.random() * 1e9),
      isDeleted: false,
      angle: 0,
      strokeColor: edge.strokeColor ?? "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: edge.strokeWidth ?? 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: { type: 2 },
      boundElements: [],
      updated: Date.now(),
      link: null,
      locked: false,
      startBinding: {
        elementId: fromNode.id,
        focus: 0.2,
        gap: 4,
      },
      endBinding: {
        elementId: toNode.id,
        focus: 0.2,
        gap: 4,
      },
      lastCommittedPoint: null,
      startArrowhead: edge.startArrowhead ?? null,
      endArrowhead: edge.endArrowhead ?? "arrow",
      points: [
        [0, 0],
        [Math.abs(toX - fromX), Math.abs(toY - fromY)],
      ],
    };

    if (edge.label) {
      arrow.label = {
        text: edge.label,
        fontSize: 14,
        fontFamily: 1,
        textAlign: "center",
        verticalAlign: "middle",
      };
    }

    elements.push(arrow);
  }

  return elements;
}

function saveDiagram(path: string, data: ExcalidrawFile): string {
  writeFileSync(path, JSON.stringify(data, null, 2), "utf-8");
  return path;
}

function openFile(path: string): void {
  const { exec } = require("node:child_process");
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  exec(`${cmd} "${path}"`);
}

// ─── Extension ───────────────────────────────────────────────────────────────

export default function (pi: ExtensionAPI) {
  // Register the create_excalidraw tool
  pi.registerTool({
    name: "create_excalidraw",
    label: "Create Excalidraw",
    description:
      "Create or overwrite an .excalidraw diagram file. Supports either raw Excalidraw elements or a simplified nodes+edges API for flowcharts.",
    promptSnippet: "Generate .excalidraw diagram files from structured data",
    promptGuidelines: [
      "Use create_excalidraw when the user asks to create a diagram, flowchart, wireframe, or visual representation.",
      "Prefer the nodes and edges parameters for flowcharts and simple diagrams.",
      "Use the elements parameter for complex custom diagrams that need precise control over shapes, arrows, text, frames, etc.",
      "When using nodes, always provide unique string ids and x/y positions. Connect nodes with edges referencing those ids.",
      "Default canvas background is white. Override appState.viewBackgroundColor for custom backgrounds.",
    ],
    parameters: Type.Object(
      {
        filename: Type.String({ description: "Path to the .excalidraw file to create or overwrite" }),
        title: Type.Optional(Type.String({ description: "Optional title or description of the diagram" })),
        nodes: Type.Optional(
          Type.Array(
            Type.Object({
              id: Type.String({ description: "Unique identifier for this node" }),
              type: StringEnum(["rectangle", "ellipse", "diamond", "text"] as const, {
                description: "Shape type",
              }),
              x: Type.Number({ description: "X coordinate" }),
              y: Type.Number({ description: "Y coordinate" }),
              width: Type.Optional(Type.Number({ description: "Width in pixels (default 150)" })),
              height: Type.Optional(Type.Number({ description: "Height in pixels (default 100)" })),
              text: Type.Optional(Type.String({ description: "Label text inside the shape" })),
              backgroundColor: Type.Optional(Type.String({ description: "Fill color hex, e.g. #c0eb75" })),
              strokeColor: Type.Optional(Type.String({ description: "Stroke color hex, e.g. #1e1e1e" })),
              fillStyle: Type.Optional(
                StringEnum(["hachure", "cross-hatch", "solid", "zigzag"] as const)
              ),
              strokeWidth: Type.Optional(Type.Number()),
              fontSize: Type.Optional(Type.Number()),
            }),
            { description: "Simplified node definitions for flowcharts" }
          )
        ),
        edges: Type.Optional(
          Type.Array(
            Type.Object({
              id: Type.String({ description: "Unique identifier for this edge" }),
              from: Type.String({ description: "Source node id" }),
              to: Type.String({ description: "Target node id" }),
              label: Type.Optional(Type.String({ description: "Text label on the arrow" })),
              strokeColor: Type.Optional(Type.String()),
              strokeWidth: Type.Optional(Type.Number()),
              startArrowhead: Type.Optional(StringEnum(["arrow", "circle", "bar"] as const)),
              endArrowhead: Type.Optional(StringEnum(["arrow", "circle", "bar"] as const)),
            }),
            { description: "Connections between nodes" }
          )
        ),
        elements: Type.Optional(
          Type.Array(Type.Object({}), {
            description:
              "Raw Excalidraw element objects. Use this for full control instead of nodes/edges. Each element needs id, type, x, y, and type-specific properties.",
          })
        ),
        appState: Type.Optional(
          Type.Object({
            viewBackgroundColor: Type.Optional(Type.String({ description: "Canvas background color" })),
            gridSize: Type.Optional(Type.Number()),
          })
        ),
      },
      { description: "Parameters for creating an Excalidraw diagram" }
    ),

    async execute(_toolCallId, params, _signal, onUpdate, ctx) {
      onUpdate?.({ content: [{ type: "text", text: `Creating Excalidraw diagram at ${params.filename}...` }] });

      const filename = resolve(ctx.cwd, params.filename);
      let elements: unknown[] = [];

      if (params.elements && params.elements.length > 0) {
        elements = params.elements;
      } else if (params.nodes && params.nodes.length > 0) {
        elements = buildRawElements(params.nodes, params.edges ?? []);
      } else {
        // Blank diagram
        elements = [];
      }

      const diagram: ExcalidrawFile = wrapElements(elements);

      if (params.appState) {
        if (params.appState.viewBackgroundColor) {
          diagram.appState.viewBackgroundColor = params.appState.viewBackgroundColor;
        }
        if (params.appState.gridSize !== undefined) {
          diagram.appState.gridSize = params.appState.gridSize;
        }
      }

      if (params.title) {
        diagram.appState.name = params.title;
      }

      saveDiagram(filename, diagram);

      return {
        content: [
          { type: "text", text: `Excalidraw diagram saved to ${filename}` },
        ],
        details: { path: filename, elementCount: elements.length },
      };
    },
  });

  // Register /excalidraw command family
  pi.registerCommand("excalidraw", {
    description: "Excalidraw commands: /excalidraw open <file> | /excalidraw new <file> | /excalidraw blank <file>",
    handler: async (args, ctx) => {
      const parts = args.trim().split(/\s+/);
      const subcommand = parts[0];
      const fileArg = parts[1];

      if (!subcommand || subcommand === "help") {
        ctx.ui.notify("Usage: /excalidraw open <file> | /excalidraw new <file> | /excalidraw blank <file>", "info");
        return;
      }

      if (!fileArg) {
        ctx.ui.notify("Please provide a file path", "error");
        return;
      }

      const filepath = resolve(ctx.cwd, fileArg);

      if (subcommand === "open") {
        openFile(filepath);
        ctx.ui.notify(`Opening ${filepath}...`, "info");
      } else if (subcommand === "new" || subcommand === "blank") {
        const diagram = wrapElements([]);
        saveDiagram(filepath, diagram);
        ctx.ui.notify(`Created blank diagram at ${filepath}`, "success");
        if (subcommand === "new") {
          openFile(filepath);
        }
      } else {
        ctx.ui.notify(`Unknown subcommand: ${subcommand}`, "error");
      }
    },
  });
}
