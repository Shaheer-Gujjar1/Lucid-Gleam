import { describe, expect, it, vi } from "vitest";

vi.mock("../firebase", () => ({
  auth: {},
  googleProvider: {},
}));

import { resolveRoleFromEmail } from "../auth";
import {
  BASE_BEHAVIOUR_POINTS,
  calculateAttendanceRate,
  calculateStudentBehaviourPoints,
  summarizeSubjectAttendance,
  validateBehaviourComment,
} from "../marksBudget";
import { getMonogram } from "../utils";
import type { Attendance, Behaviour } from "../db";

describe("resolveRoleFromEmail", () => {
  it("routes emails containing 'student' between @ and .uol to student", () => {
    expect(resolveRoleFromEmail("70123456@student.uol.edu.pk")).toBe("student");
    expect(resolveRoleFromEmail("ali@cs-student.uol.edu.pk")).toBe("student");
  });

  it("routes all other @*.uol.edu.pk and @uol.edu.pk emails to teacher", () => {
    expect(resolveRoleFromEmail("shaheer@teacher.uol.edu.pk")).toBe("teacher");
    expect(resolveRoleFromEmail("faculty@cs.uol.edu.pk")).toBe("teacher");
    expect(resolveRoleFromEmail("dean@uol.edu.pk")).toBe("teacher");
  });

  it("rejects non-UOL or invalid emails", () => {
    expect(resolveRoleFromEmail("user@gmail.com")).toBeNull();
    expect(resolveRoleFromEmail("user@student.uol.edu.pk.evil.com")).toBeNull();
    expect(resolveRoleFromEmail("")).toBeNull();
    expect(resolveRoleFromEmail(null)).toBeNull();
  });

  it("matches Firestore rules email regex logic across edge cases", () => {
    const isUolRule = /^.*@([a-z0-9-]+\.)?uol\.edu\.pk$/;
    const isStudentRule = /^.*@[^@]*student[^@]*\.uol\.edu\.pk$/;
    const evalRuleRole = (raw: string) => {
      const e = raw.trim().toLowerCase();
      if (!isUolRule.test(e)) return null;
      return isStudentRule.test(e) ? "student" : "teacher";
    };

    const cases = [
      "70123456@student.uol.edu.pk",
      "ali@cs-student.uol.edu.pk",
      "student.ahmed@cs.uol.edu.pk",
      "faculty@uol.edu.pk",
      "teacher@lhr.uol.edu.pk",
      "attacker@uol.edu.pk.evil.com",
      "someone@gmail.com",
    ];
    for (const email of cases) {
      expect(evalRuleRole(email)).toBe(resolveRoleFromEmail(email));
    }
  });
});

describe("marksBudget core calculations", () => {
  it("calculates attendance rate with excused toggle", () => {
    const records = [
      { status: "present" },
      { status: "late" },
      { status: "excused" },
      { status: "absent" },
    ] as Attendance[];

    expect(calculateAttendanceRate(records, false)).toBe(0.5);
    expect(calculateAttendanceRate(records, true)).toBe(0.75);
    expect(calculateAttendanceRate([], false)).toBe(0);
  });

  it("computes behaviour points with Likert deltas, late penalty, and blacklist penalty", () => {
    const behaviours = [{ rating: "excellent" }, { rating: "poor" }] as Behaviour[];
    const attendance = [
      { status: "late" },
      { status: "absent", blacklistedAbsent: true },
    ] as Attendance[];

    // 100 + 2 (excellent) - 5 (poor) - 1 (late) - 2 (blacklisted absent) = 94
    expect(calculateStudentBehaviourPoints(behaviours, attendance)).toBe(94);
    expect(calculateStudentBehaviourPoints([], [])).toBe(BASE_BEHAVIOUR_POINTS);
  });

  it("summarizes subject attendance and flags subjects below threshold", () => {
    const summary = summarizeSubjectAttendance(
      [
        { subjectName: "Operating Systems", status: "present" },
        { subjectName: "Operating Systems", status: "absent" },
        { subjectName: "Algorithms", status: "present" },
      ],
      false,
      75
    );
    const os = summary.find((s) => s.subjectName === "Operating Systems");
    const algo = summary.find((s) => s.subjectName === "Algorithms");
    expect(os?.rate).toBe(50);
    expect(os?.belowThreshold).toBe(true);
    expect(os?.classesNeeded).toBe(2);
    expect(algo?.rate).toBe(100);
    expect(algo?.belowThreshold).toBe(false);
  });

  it("validates and sanitizes behaviour comments", () => {
    expect(validateBehaviourComment("  Good participation  ")).toEqual({
      valid: true,
      sanitized: "Good participation",
    });
    expect(validateBehaviourComment("<script>alert(1)</script>").valid).toBe(false);
  });
});

describe("getMonogram", () => {
  it("extracts two-letter uppercase monograms", () => {
    expect(getMonogram("Operating Systems")).toBe("OS");
    expect(getMonogram("Algorithms")).toBe("AL");
    expect(getMonogram("")).toBe("MM");
  });
});
