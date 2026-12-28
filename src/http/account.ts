#!/usr/bin/env node
/**
 * Manages the accounts file: node dist/http/account.js <add|disable|enable|rekey|list> [id] [options].
 * A new key is printed once and cannot be shown again.
 */

import { closeSync, openSync, rmSync } from "node:fs";
import { parseArgs } from "node:util";
import { ACCOUNT_ID, accountsIn, DEFAULT_PER_DAY, DEFAULT_PER_MINUTE, keyDigest, newKey, writeAccounts, type Account } from "./accounts.js";

const USAGE = `사용법: node dist/http/account.js <명령> [이름] [선택]
  add <이름>      계정을 만들고 접속 키를 한 번 보여 줍니다
                  --per-day 숫자(기본 ${DEFAULT_PER_DAY}) --per-minute 숫자(기본 ${DEFAULT_PER_MINUTE}) --expires YYYY-MM-DD --drafts(초안 도구도 허용)
  rekey <이름>    접속 키를 새로 만듭니다. 전 키는 바로 막힙니다
  disable <이름>  막습니다
  enable <이름>   다시 엽니다
  list            계정 목록
계정 파일의 위치는 AGENTLINK_HTTP_ACCOUNTS_FILE에 적습니다. 이름은 기록에 남으니 사람 이름이나 연락처를 쓰지 마세요.`;

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function parsed() {
  try {
    return parseArgs({ allowPositionals: true, options: {
      "per-day": { type: "string" }, "per-minute": { type: "string" }, expires: { type: "string" }, drafts: { type: "boolean" },
    } });
  } catch { return stop(USAGE); }
}

const { values, positionals: [command, id, ...rest] } = parsed();
const path = process.env.AGENTLINK_HTTP_ACCOUNTS_FILE || stop("AGENTLINK_HTTP_ACCOUNTS_FILE에 계정 파일의 위치를 적어 주세요.");
if (rest.length || (command === "list") !== (id === undefined)) stop(USAGE);
// Two commands at once would each write back the list they read, and one change would be lost.
if (command !== "list") {
  const lock = `${path}.lock`;
  try { closeSync(openSync(lock, "wx", 0o600)); } catch (error) {
    stop((error as NodeJS.ErrnoException).code === "EEXIST"
      ? `다른 계정 명령이 돌고 있어 아무것도 바꾸지 않았습니다. 잠시 뒤 다시 하세요. 돌고 있는 명령이 없는데도 이러면 ${lock} 파일을 지우세요.`
      : "계정 파일이 있는 폴더에 쓸 수 없습니다.");
  }
  process.on("exit", () => rmSync(lock, { force: true }));
}
let accounts: Account[];
try { accounts = accountsIn(path); } catch { stop("계정 파일을 읽을 수 없습니다. 고친 뒤 다시 하세요."); }

const save = () => { try { writeAccounts(path, accounts); } catch { stop("저장하지 못했습니다. 이름, 횟수, 날짜를 확인하세요."); } };
const found = (): Account => accounts.find((account) => account.id === id) ?? stop("그런 계정이 없습니다.");
const showKey = (key: string) => { console.log(key); console.error("이 접속 키는 다시 볼 수 없습니다. 지금 안전한 곳에 옮겨 적으세요."); };

switch (command) {
  case "add": {
    if (!ACCOUNT_ID.test(id)) stop("이름은 영문 소문자로 시작하고 소문자, 숫자, -로 3~32자여야 합니다.");
    if (accounts.some((account) => account.id === id)) stop("이미 있는 이름입니다.");
    const key = newKey();
    accounts.push({
      id, key_sha256: keyDigest(key), per_day: Number(values["per-day"] ?? DEFAULT_PER_DAY), per_minute: Number(values["per-minute"] ?? DEFAULT_PER_MINUTE),
      toolset: values.drafts ? "all" : "guide", ...(values.expires === undefined ? {} : { expires_on: values.expires }), disabled: false,
    });
    save();
    showKey(key);
    break;
  }
  case "rekey": {
    const key = newKey();
    found().key_sha256 = keyDigest(key);
    save();
    showKey(key);
    break;
  }
  case "disable": case "enable":
    found().disabled = command === "disable";
    save();
    break;
  case "list":
    for (const { key_sha256: _digest, ...shown } of accounts) console.log(JSON.stringify(shown));
    break;
  default: stop(USAGE);
}
