/**
 * The three tools that find and compare the rules each ministry wrote (Core 0.11.12 `agency_rules_tools`). The subsidy
 * and national R&D domains register them with the same inputs, so the definitions are shared; each domain adds its
 * prefix, subject and example questions. They are optional: an older domain without them keeps its other tools.
 */
import { z } from "zod";
import type { ToolKind } from "./toolset.js";
import { BROKEN_TEXT, DATE_SHAPE } from "./input-errors.js";

export const AGENCY_RULE_TOOLS = ["search_agency_rules", "compare_agency_rules", "get_agency_rule"] as const;

export interface AgencyRuleTexts {
  prefix: string;
  /** What the rules are about: "보조금과 정부지원사업". */
  subject: string;
  /** Example questions for search, compare and get. */
  examples: readonly [string, string, string];
  /** A few topics compare knows; the domain answers an unknown topic with the full list. */
  topics: string;
}

type Register = (name: (typeof AGENCY_RULE_TOOLS)[number], kind: ToolKind, description: string, shape: z.ZodRawShape) => void;

const whole = (value: string) => !/\p{Surrogate}/u.test(value);
// The domain publishes these lengths and this exact pattern, and discovery checks that they are equal.
const text = (max: number) => z.string().min(1).max(max).refine(whole, BROKEN_TEXT);
const agency = z.string().max(40).refine(whole, BROKEN_TEXT);
const asOf = { as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, DATE_SHAPE).nullable().optional().describe("기준일(YYYY-MM-DD). 빼면 오늘") };
const limit = z.number().int().min(1).max(30).optional();

export function registerAgencyRuleTools(reg: Register, { prefix, subject, examples, topics }: AgencyRuleTexts): void {
  reg("search_agency_rules", "guide",
    `부처와 전문기관마다 다른 ${subject} 규정의 조문을 낱말로 찾을 때 씁니다. 예: '${examples[0]}' 꼭 필요한 입력: query. 0건은 규정이 없다는 뜻이 아닙니다. 어느 규정이 적용되는지는 정하지 않습니다.`,
    { query: text(200).describe("찾을 낱말"), agency: agency.nullable().optional().describe("부처. 줄임말도 됩니다."), ...asOf, limit });
  reg("compare_agency_rules", "guide",
    `한 주제를 ${subject} 규정에서 부처별로 나란히 비교할 때 씁니다. 예: '${examples[1]}' 꼭 필요한 입력: topic(${topics} 등). 못 찾은 부처도 규정이 없다는 뜻이 아닙니다.`,
    {
      topic: text(200).describe("비교할 주제"), agencies: z.array(agency).max(20).nullable().optional().describe("빼면 모든 부처"),
      include_programs: z.boolean().optional().describe("true면 개별 사업 규정도"), ...asOf, limit, offset: z.number().int().min(0).optional(),
    });
  reg("get_agency_rule", "guide",
    `부처 규정 조문 하나의 전문과 예외, 위임 관계를 볼 때 씁니다. 예: '${examples[2]}' 꼭 필요한 입력: article_id(${prefix}search_agency_rules 결과의 번호). 사람이 확인하기 전 자료이니 원문과 대조하세요.`,
    { article_id: text(80).describe("조문 번호. 문서 번호만 넣으면 조문 목록"), ...asOf });
}
