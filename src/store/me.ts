// 自分のメンバー情報（この端末だけに保存する）。
// デモは 0 人から始まる（架空メンバーは置かない）。チームの人数差は
// engine 側の倍率（calcTeamMultiplier）で埋めるので、人数が同じである必要はない。
//
// 履歴は member_id で持つ。名前を変えたら、過去の履歴の表示名も
// nameOf() を通して新しい名前に変わる（これで正しい）。
import { TEAM_CAPACITY } from "../config/settings";

export type TeamId = "A" | "B";

export type MemberInfo = {
  member_id: string;
  team: TeamId;
  display_name: string; // チーム選択の直後は空。名前を決めると入る
  joined_at: string; // ISO 8601
};

// チーム参加・名前付けで弾かれた理由。画面側はこの code で文言を出し分ける。
export type MemberErrorCode =
  | "already_joined"
  | "not_joined"
  | "team_full"
  | "name_empty"
  | "name_too_long"
  | "name_duplicate";

export class MemberError extends Error {
  constructor(public code: MemberErrorCode, message: string) {
    super(message);
    this.name = "MemberError";
  }
}

const STORAGE_KEY = "drone-territory-me";
const MAX_NAME_LENGTH = 12;

type StoreData = {
  selfId: string | null;
  members: MemberInfo[];
};

// localStorage が無い環境（単体テストの node）ではメモリ上の代替を使う
const memory = new Map<string, string>();

function readRaw(): StoreData {
  let raw: string | null = null;
  try {
    if (typeof localStorage !== "undefined") raw = localStorage.getItem(STORAGE_KEY);
    else raw = memory.get(STORAGE_KEY) ?? null;
  } catch {
    raw = memory.get(STORAGE_KEY) ?? null;
  }
  if (raw) {
    try {
      const data = JSON.parse(raw) as StoreData;
      if (data && Array.isArray(data.members)) return data;
    } catch {
      /* 壊れていたら初期値にする */
    }
  }
  return { selfId: null, members: [] };
}

function writeRaw(data: StoreData): void {
  const raw = JSON.stringify(data);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, raw);
      return;
    }
  } catch {
    /* localStorage が使えないときはメモリに退避 */
  }
  memory.set(STORAGE_KEY, raw);
}

function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // randomUUID が無い環境向けの簡易フォールバック
  return "m-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function nowIso(): string {
  return new Date().toISOString();
}

/** そのチームにあと何人入れるか（定員と合計上限の小さい方）。0 なら満員。 */
function remainingSlotsOf(data: StoreData, team: TeamId): number {
  const inTeam = data.members.filter((m) => m.team === team).length;
  const perTeamLeft = TEAM_CAPACITY.perTeam - inTeam;
  const totalLeft = TEAM_CAPACITY.total - data.members.length;
  return Math.max(0, Math.min(perTeamLeft, totalLeft));
}

// ---- 公開 API ----

/** 自分のメンバー情報。まだチームを選んでいなければ null。 */
export function getMe(): MemberInfo | null {
  const data = readRaw();
  if (!data.selfId) return null;
  return data.members.find((m) => m.member_id === data.selfId) ?? null;
}

/** そのチームのメンバー一覧（実際に参加した人だけ）。 */
export function listMembers(team: TeamId): MemberInfo[] {
  return readRaw().members.filter((m) => m.team === team).map((m) => ({ ...m }));
}

/** そのチームにあと何人入れるか。 */
export function remainingSlots(team: TeamId): number {
  return remainingSlotsOf(readRaw(), team);
}

/** そのチームが満員か。満員のチームは選べない。 */
export function isTeamFull(team: TeamId): boolean {
  return remainingSlotsOf(readRaw(), team) === 0;
}

/**
 * チームに参加する。一度決めたら変えられない（2回目はエラー）。
 * 満員のチームには参加できない。名前はこの時点では空（あとで setDisplayName）。
 */
export function joinTeam(team: TeamId): MemberInfo {
  const data = readRaw();
  if (data.selfId) {
    throw new MemberError("already_joined", "すでにチームに参加しています");
  }
  if (remainingSlotsOf(data, team) === 0) {
    throw new MemberError("team_full", `Team ${team} は満員です`);
  }
  const member: MemberInfo = { member_id: newId(), team, display_name: "", joined_at: nowIso() };
  data.members.push(member);
  data.selfId = member.member_id;
  writeRaw(data);
  return { ...member };
}

/**
 * 表示名を決める／変える。前後の空白を取り除いて 1〜12 文字。
 * 同じチームに同じ名前があればエラー。
 */
export function setDisplayName(name: string): MemberInfo {
  const data = readRaw();
  if (!data.selfId) {
    throw new MemberError("not_joined", "先にチームを選んでください");
  }
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    throw new MemberError("name_empty", "名前を入力してください");
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new MemberError("name_too_long", `名前は${MAX_NAME_LENGTH}文字までです`);
  }
  const self = data.members.find((m) => m.member_id === data.selfId);
  if (!self) throw new MemberError("not_joined", "先にチームを選んでください");
  const dup = data.members.some(
    (m) => m.member_id !== self.member_id && m.team === self.team && m.display_name.trim() === trimmed,
  );
  if (dup) {
    throw new MemberError("name_duplicate", "同じチームに同じ名前の人がいます");
  }
  self.display_name = trimmed;
  writeRaw(data);
  return { ...self };
}

/** member_id から表示名を引く（履歴表示に使う。名前変更が過去にも反映される）。 */
export function nameOf(memberId: string): string {
  const m = readRaw().members.find((x) => x.member_id === memberId);
  return m?.display_name || "（名前未設定）";
}

/**
 * 自分以外のメンバーを登録する。将来のサーバー同期で他端末の参加を取り込む用途。
 * 単体テストでチームを満員にするのにも使う。定員・名前の重複はここでも検査する。
 */
export function addMember(team: TeamId, displayName: string): MemberInfo {
  const data = readRaw();
  if (remainingSlotsOf(data, team) === 0) {
    throw new MemberError("team_full", `Team ${team} は満員です`);
  }
  const trimmed = displayName.trim();
  if (trimmed.length > MAX_NAME_LENGTH) {
    throw new MemberError("name_too_long", `名前は${MAX_NAME_LENGTH}文字までです`);
  }
  if (trimmed.length > 0 && data.members.some((m) => m.team === team && m.display_name.trim() === trimmed)) {
    throw new MemberError("name_duplicate", "同じチームに同じ名前の人がいます");
  }
  const member: MemberInfo = { member_id: newId(), team, display_name: trimmed, joined_at: nowIso() };
  data.members.push(member);
  writeRaw(data);
  return { ...member };
}

/** この端末のメンバー情報をすべて消す（デモのやり直し・テスト用）。 */
export function reset(): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  memory.delete(STORAGE_KEY);
}
