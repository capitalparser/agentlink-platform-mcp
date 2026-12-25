/** Optional owned-invoice preparation tools bridged to the tax domain. */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { TaxDomainClientLike } from "./bridge.js";
import { isBridgeError } from "./bridge.js";
import type { ToolContract } from "../discovery.js";
import { closedObject } from "../input-errors.js";
import type { ToolKind } from "../toolset.js";

type ExpectedAnnotations = NonNullable<ToolContract["expectedAnnotations"]>;

const PREPARE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const LOOKUP_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const requestShape: z.ZodRawShape = {
  request: z.record(z.string(), z.unknown()).describe("세금계산서 요청 전체와 값의 출처"),
};

const requestIdShape: z.ZodRawShape = {
  request_id: z.string().describe("tax_prepare_invoice 결과의 요청 번호"),
};

export interface RegisteredInvoiceTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

function registerOptionalTool(
  server: McpServer,
  client: TaxDomainClientLike,
  name: string,
  domainName: string,
  kind: ToolKind,
  description: string,
  shape: z.ZodRawShape,
  expectedAnnotations: ExpectedAnnotations,
): { contract: ToolContract; handle: RegisteredTool } {
  const handle = server.registerTool(name, { description, inputSchema: closedObject(shape), annotations: expectedAnnotations }, async (args) => {
    const result: CallToolResult = await client.callToolResult(domainName, args as Record<string, unknown>);
    return { ...result, ...(isBridgeError(result.structuredContent) ? { isError: true } : {}) };
  });
  handle.disable();

  return {
    handle,
    contract: {
      publicName: name,
      domainName,
      kind,
      inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      optional: true,
      expectedAnnotations,
    },
  };
}

/** Register the locally backed, optional invoice tools without the generic review-draft notice. */
export function registerInvoiceTools(server: McpServer, client: TaxDomainClientLike): RegisteredInvoiceTools {
  const prepare = registerOptionalTool(
    server,
    client,
    "tax_prepare_invoice",
    "prepare_invoice",
    "draft",
    "이 컴퓨터에 저장할 세금계산서 발급 요청을 만들거나 고칠 때 씁니다. 예: '이번 달 용역 대금 세금계산서를 준비해 주세요.' 꼭 필요한 입력: request에 거래 내용과 그 값이 어디서 왔는지. 발급하거나 국세청에 보내지 않습니다. 발급은 사람이 홈택스에서 합니다. 이름이나 주민등록번호는 넣지 마세요.",
    requestShape,
    PREPARE_ANNOTATIONS,
  );
  const status = registerOptionalTool(
    server,
    client,
    "tax_get_invoice_status",
    "get_invoice_status",
    "draft",
    "준비해 둔 세금계산서 요청이 어디까지 됐는지 볼 때 씁니다. 예: '어제 만든 세금계산서 요청은 어떤 상태인가요?' 꼭 필요한 입력: request_id(tax_prepare_invoice 결과에 나온 번호). 이 컴퓨터에 저장된 내용만 읽고, 홈택스에서 실제로 발급됐는지는 조회하지 않습니다.",
    requestIdShape,
    LOOKUP_ANNOTATIONS,
  );
  const handoff = registerOptionalTool(
    server,
    client,
    "tax_get_invoice_handoff",
    "get_invoice_handoff",
    "draft",
    "준비해 둔 세금계산서 요청을 사람이 홈택스에 옮겨 적을 수 있게 칸별 값으로 볼 때 씁니다. 예: '홈택스에 넣을 값을 칸 순서로 보여 주세요.' 꼭 필요한 입력: request_id(tax_prepare_invoice 결과에 나온 번호). 홈택스를 대신 조작하거나 제출하지 않습니다.",
    requestIdShape,
    LOOKUP_ANNOTATIONS,
  );

  return {
    contracts: [prepare.contract, status.contract, handoff.contract],
    handles: [prepare.handle, status.handle, handoff.handle],
  };
}
