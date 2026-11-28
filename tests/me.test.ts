// 自分のメンバー情報（src/store/me.ts）のテスト
import { beforeEach, describe, expect, it } from "vitest";
import {
  getMe,
  joinTeam,
  setDisplayName,
  listMembers,
  remainingSlots,
  isTeamFull,
  addMember,
  nameOf,
  reset,
  MemberError,
} from "../src/store/me";
import { TEAM_CAPACITY } from "../src/config/settings";

beforeEach(() => reset());

describe("チーム参加", () => {
  it("最初は未参加（getMe は null）", () => {
    expect(getMe()).toBeNull();
  });

  it("参加すると team が入り、名前はまだ空", () => {
    const me = joinTeam("A");
    expect(me.team).toBe("A");
    expect(me.display_name).toBe("");
    expect(getMe()?.team).toBe("A");
  });

  it("2回目の参加はエラー（一度決めたら変えられない）", () => {
    joinTeam("A");
    expect(() => joinTeam("B")).toThrowError(MemberError);
    try {
      joinTeam("B");
    } catch (e) {
      expect((e as MemberError).code).toBe("already_joined");
    }
  });

  it("満員のチームには参加できない", () => {
    // 定員まで他のメンバーで埋める
    for (let i = 0; i < TEAM_CAPACITY.perTeam; i++) addMember("A", `a${i}`);
    expect(isTeamFull("A")).toBe(true);
    expect(remainingSlots("A")).toBe(0);
    try {
      joinTeam("A");
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as MemberError).code).toBe("team_full");
    }
    // 空いているチームには入れる
    expect(() => joinTeam("B")).not.toThrow();
  });

  it("残り人数は定員から参加済みを引いた数", () => {
    expect(remainingSlots("A")).toBe(TEAM_CAPACITY.perTeam);
    addMember("A", "a1");
    expect(remainingSlots("A")).toBe(TEAM_CAPACITY.perTeam - 1);
  });

  it("合計上限を超えると満員になる", () => {
    // A を定員まで、B を合計上限まで埋める
    for (let i = 0; i < TEAM_CAPACITY.perTeam; i++) addMember("A", `a${i}`);
    const remainForTotal = TEAM_CAPACITY.total - TEAM_CAPACITY.perTeam;
    for (let i = 0; i < remainForTotal; i++) addMember("B", `b${i}`);
    // 合計上限に達したので B も満員
    expect(isTeamFull("B")).toBe(true);
  });
});

describe("名前のルール", () => {
  beforeEach(() => {
    reset();
    joinTeam("A");
  });

  it("空白だけはエラー", () => {
    try {
      setDisplayName("   ");
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as MemberError).code).toBe("name_empty");
    }
  });

  it("13文字はエラー（12文字まで）", () => {
    try {
      setDisplayName("あ".repeat(13));
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as MemberError).code).toBe("name_too_long");
    }
  });

  it("12文字は通る", () => {
    const me = setDisplayName("あ".repeat(12));
    expect(me.display_name).toBe("あ".repeat(12));
  });

  it("前後の空白は取り除いて保存する", () => {
    const me = setDisplayName("  さくら  ");
    expect(me.display_name).toBe("さくら");
  });

  it("同じチームに同じ名前があればエラー", () => {
    addMember("A", "さくら"); // 同じチームに既にいる
    try {
      setDisplayName("さくら");
      throw new Error("should have thrown");
    } catch (e) {
      expect((e as MemberError).code).toBe("name_duplicate");
    }
  });

  it("別のチームなら同じ名前でよい", () => {
    reset();
    addMember("A", "さくら");
    joinTeam("B");
    expect(() => setDisplayName("さくら")).not.toThrow();
    expect(getMe()?.display_name).toBe("さくら");
  });

  it("あとから名前を変えられる", () => {
    setDisplayName("はると");
    setDisplayName("ひなた");
    expect(getMe()?.display_name).toBe("ひなた");
  });
});

describe("履歴の表示名（member_id で引く）", () => {
  it("名前を変えると nameOf も新しい名前になる", () => {
    const me = joinTeam("A");
    setDisplayName("はると");
    expect(nameOf(me.member_id)).toBe("はると");
    setDisplayName("ひなた");
    // 同じ member_id でも、引くと新しい名前になる
    expect(nameOf(me.member_id)).toBe("ひなた");
  });
});

describe("listMembers", () => {
  it("そのチームのメンバーだけ返す", () => {
    addMember("A", "a1");
    addMember("B", "b1");
    joinTeam("A");
    setDisplayName("じぶん");
    expect(listMembers("A").map((m) => m.display_name).sort()).toEqual(["a1", "じぶん"]);
    expect(listMembers("B").map((m) => m.display_name)).toEqual(["b1"]);
  });
});
