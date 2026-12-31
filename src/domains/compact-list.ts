/**
 * Leaves out of tools/list what every tool repeats and no client needs: `$schema` (the SDK writes the same draft-07
 * address on each input schema, and the keywords used here mean the same in every draft the protocol allows) and
 * `execution: { taskSupport: "forbidden" }` (the protocol's meaning when it is absent). About 90 bytes a tool, which is
 * room for more domains. How a tool is called and how its input is checked do not change.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema, type ListToolsResult, type Tool } from "@modelcontextprotocol/sdk/types.js";

type ListHandler = (request: unknown, extra: unknown) => Promise<ListToolsResult>;

export function compactTool(tool: Tool): Tool {
  const { execution, inputSchema, ...rest } = tool;
  const { $schema: _schema, ...schema } = inputSchema as Tool["inputSchema"] & { $schema?: string };
  return {
    ...rest, inputSchema: schema as Tool["inputSchema"],
    ...(execution?.taskSupport && execution.taskSupport !== "forbidden" ? { execution } : {}),
  };
}

/** Call after the tools are registered: the SDK sets its own tools/list handler with the first one. */
export function compactToolList(server: McpServer): void {
  const handlers = (server.server as unknown as { _requestHandlers: Map<string, ListHandler> })._requestHandlers;
  const original = handlers.get("tools/list");
  if (!original) throw new Error("tools/list has no handler yet");
  server.server.setRequestHandler(ListToolsRequestSchema, async (request, extra) => {
    const result = await original(request, extra);
    return { ...result, tools: result.tools.map(compactTool) };
  });
}
