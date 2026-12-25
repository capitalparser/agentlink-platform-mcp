/** Fixed Korean text for a domain call that failed. It carries no path, value or text from the domain; programs read error_code. */

export type BridgeErrorSuffix =
  | "UNAVAILABLE"
  | "TIMEOUT"
  | "TOOL_ERROR"
  | "ERROR"
  | "TOOL_MISSING"
  | "SCHEMA_MISMATCH"
  | "TOOL_UNKNOWN"
  | "OPTION_UNSUPPORTED"
  | "CONFIG_INVALID";

/** `label` is the Korean name of the domain, as in the README. Every text says that a failure is not an answer or what to do next. */
export function failureMessage(label: string, suffix: BridgeErrorSuffix): string {
  const domain = `${label} 도메인`;
  switch (suffix) {
    case "UNAVAILABLE": return `${domain}에 연결하지 못했습니다. agentlink_bridge_status를 refresh: true로 불러 다시 연결하세요.`;
    case "TIMEOUT": return `${domain}이 제한시간 안에 답하지 않았습니다. 결과가 없다는 뜻이 아닙니다. 잠시 뒤 다시 부르세요.`;
    case "TOOL_ERROR": return `${domain}이 요청을 처리하지 못하고 오류를 냈습니다. 도구의 입력 설명과 넣은 값을 확인하세요.`;
    case "ERROR": return `${domain}이 보낸 결과의 형식이 맞지 않아 전달하지 않았습니다. 결과가 없다는 뜻이 아닙니다.`;
    case "TOOL_MISSING": return `설치된 ${domain}에 필요한 도구가 없습니다. 이 서버에 맞는 버전인지 확인하세요.`;
    case "SCHEMA_MISMATCH": return `설치된 ${domain}의 도구 입력 형식이 이 서버와 다릅니다. 이 서버에 맞는 버전인지 확인하세요.`;
    case "TOOL_UNKNOWN": return `이 서버가 다루지 않는 ${domain} 도구입니다.`;
    case "OPTION_UNSUPPORTED": return `연결된 ${domain} 버전이 지원하지 않는 선택 칸을 넣었습니다. 도메인을 새 버전으로 바꾸세요. 그 칸을 빼고 부르면 다른 조건의 결과가 나올 수 있습니다.`;
    case "CONFIG_INVALID": return `${domain}의 연결 설정이 잘못됐습니다. 이 서버의 환경 변수를 확인하세요.`;
  }
}
