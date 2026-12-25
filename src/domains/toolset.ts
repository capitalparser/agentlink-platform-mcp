/**
 * Tool kinds and the AGENTLINK_TOOLSET switch.
 *
 * Every domain tool states one kind next to its definition:
 * - "guide": finds or explains rules, explains a workflow, or reports connection state.
 * - "draft": takes the caller's own records and makes a work product (worksheet, calculation, check, draft).
 *
 * The default lists guide tools only (AGENTLINK_TOOLSET unset, empty or "guide"). AGENTLINK_TOOLSET=all also lists
 * the draft tools, exactly as the list was before the switch existed. A hidden tool is taken out of the server's
 * tool table, so tools/list omits it and a call by name is answered like any unknown name; its contract is still
 * passed to discovery. Any other value is a configuration error: the narrower set (guide) is used and
 * agentlink_bridge_status reports it, without repeating the value.
 */

import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";

export const TOOL_KINDS = ["guide", "draft"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];

export const TOOLSETS = ["all", "guide"] as const;
export type Toolset = (typeof TOOLSETS)[number];

export const DEFAULT_TOOLSET: Toolset = "guide";

export const TOOLSET_ENV = "AGENTLINK_TOOLSET";
export const TOOLSET_ERROR_CODE = "TOOLSET_CONFIG_INVALID";

export interface ToolsetSelection {
  /** The set in effect. */
  selected: Toolset;
  /** True when the variable held a value that is not a toolset name; `selected` is then "guide". */
  configInvalid?: true;
}

/** Unset and the empty string mean the default, "guide". Names are matched exactly, like the other AGENTLINK_* settings. */
export function toolsetFromEnv(env: NodeJS.ProcessEnv = process.env): ToolsetSelection {
  const raw = env[TOOLSET_ENV];
  if (raw === undefined || raw === "") return { selected: DEFAULT_TOOLSET };
  if ((TOOLSETS as readonly string[]).includes(raw)) return { selected: raw as Toolset };
  return { selected: "guide", configInvalid: true };
}

/** A tool without a valid kind is never shown in a narrowed set. */
export function toolsetShows(toolset: Toolset, kind: unknown): boolean {
  return toolset === "all" || kind === "guide";
}

/** Public names of the tools whose kind is missing or not one of TOOL_KINDS. */
export function unclassifiedTools(contracts: readonly { publicName: string; kind?: unknown }[]): string[] {
  return contracts.filter(({ kind }) => !(TOOL_KINDS as readonly unknown[]).includes(kind)).map(({ publicName }) => publicName);
}

/**
 * Take one registered tool out of the server for good. The domain's status listener keeps its handle and still
 * calls enable() and disable() on it; those become no-ops so the tool cannot come back or announce a list change.
 */
export function hideTool(handle: RegisteredTool): void {
  handle.remove();
  handle.enable = handle.disable = handle.remove = () => {};
  handle.update = () => {};
}

export interface ToolsetStatus {
  selected: Toolset;
  state: "ok" | "invalid";
  error_code?: typeof TOOLSET_ERROR_CODE;
  /** Verified tools of connected domains that this setting keeps out of the list right now. */
  hidden_tool_count: number;
  message: string;
}

/** Status row shown while draft tools are hidden (the default). Fixed text: the variable's value is never repeated. */
export function toolsetStatus(selection: ToolsetSelection, hiddenToolCount: number): ToolsetStatus {
  const hidden = `지금 연결된 분야의 작업표·계산·점검 초안 도구 ${hiddenToolCount}개는 가려져 있습니다.`;
  const restore = `초안 도구까지 쓰려면 ${TOOLSET_ENV}=all로 서버를 다시 시작하세요.`;
  if (selection.configInvalid) return {
    selected: selection.selected, state: "invalid", error_code: TOOLSET_ERROR_CODE, hidden_tool_count: hiddenToolCount,
    message: `${TOOLSET_ENV} 값을 알 수 없어 안내 도구만 켰습니다. 쓸 수 있는 값은 all(모두)과 guide(안내만)입니다. ${hidden} 값을 고친 뒤 서버를 다시 시작하세요.`,
  };
  return {
    selected: selection.selected, state: "ok", hidden_tool_count: hiddenToolCount,
    message: `안내 도구만 켜져 있습니다(기본값). ${hidden} ${restore}`,
  };
}

/**
 * A description is one text, or two when the text recommends a draft tool: `all` is listed when every tool is,
 * `guide` when draft tools are hidden, and then says how to turn the recommended tool on instead of only naming it.
 */
export type ToolDescription = string | { all: string; guide: string };

export const TURN_ON_DRAFT_TOOLS = `${TOOLSET_ENV}=all`;

/** The `guide` text is the `all` text with one passage reworded; a passage that is not there is a mistake. */
export function rewordedForGuide(all: string, passage: string, guidePassage: string): { all: string; guide: string } {
  if (!all.includes(passage)) throw new Error("rewordedForGuide: passage not found");
  return { all, guide: all.replace(passage, guidePassage) };
}

/** The text a tool is registered with. */
export const allText = (description: ToolDescription): string => (typeof description === "string" ? description : description.all);

/** Contract field for the reworded text, when there is one. */
export const guideTextOf = (description: ToolDescription): { guideDescription?: string } =>
  (typeof description === "string" ? {} : { guideDescription: description.guide });
