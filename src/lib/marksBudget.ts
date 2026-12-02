import type { Attendance, Behaviour, BehaviourRating } from "./db";

export const MAX_TOTAL_MARKS = 100;
export const MAX_ATTENDANCE_BEHAVIOUR_MARKS = 50;
export const MARKS_SHEET_STORAGE_KEY = "markssheet-config";
export const BASE_BEHAVIOUR_POINTS = 100;
export const LATE_ATTENDANCE_PENALTY = 1;
export const BLACKLIST_ABSENT_PENALTY = 2;
export const DEFAULT_LATE_THRESHOLD_PERCENT = 25;
export const ATTENDANCE_WARNING_THRESHOLD = 75;
export const MAX_BEHAVIOUR_COMMENT_LENGTH = 80;

const UNSAFE_CODE_OR_SQL_PATTERN =
  /(<|>|\{|\}|`|;|\\|\$|\b(?:union\s+select|select\s+.+\s+from|insert\s+into|update\s+.+\s+set|delete\s+from|drop\s+(?:table|database)|alter\s+table|truncate\s+table|exec\s*\(|javascript:|on\w+\s*=)\b|--|\/\*|\*\/|'\s*(?:or|and)\s+['\d]|\b(?:or|and)\s+\d+\s*=\s*\d+)/i;

export function validateBehaviourComment(raw: string): { valid: boolean; sanitized: string; error?: string } {
  const trimmed = raw.trim();
  if (trimmed.length > MAX_BEHAVIOUR_COMMENT_LENGTH) {
    return {
      valid: false,
      sanitized: trimmed.slice(0, MAX_BEHAVIOUR_COMMENT_LENGTH),
      error: `Comments cannot exceed ${MAX_BEHAVIOUR_COMMENT_LENGTH} characters`,
    };
  }
  if (UNSAFE_CODE_OR_SQL_PATTERN.test(trimmed)) {
    return {
      valid: false,
      sanitized: trimmed,
      error: "Code, HTML tags, or SQL-like syntax is not allowed in comments",
    };
  }
  return { valid: true, sanitized: trimmed };
}

export const BEHAVIOUR_LIKERT_SCALE: Record<
  BehaviourRating,
  { likert: number; delta: number; label: string; shortLabel: string }
> = {
  excellent: { likert: 5, delta: 2, label: "5 · Excellent (+2 pts)", shortLabel: "5 · Excellent" },
  good: { likert: 4, delta: 1, label: "4 · Good (+1 pt)", shortLabel: "4 · Good" },
  satisfactory: { likert: 3, delta: 0, label: "3 · Satisfactory (0)", shortLabel: "3 · Satisfactory" },
  needs_improvement: { likert: 2, delta: -3, label: "2 · Needs Improvement (-3 pts)", shortLabel: "2 · Needs Impr." },
  poor: { likert: 1, delta: -5, label: "1 · Poor (-5 pts)", shortLabel: "1 · Poor" },
};

export function getExcusedAsPresent(): boolean {
  try {
    return localStorage.getItem("excusedAsPresent") !== "false";
  } catch {
    return true;
  }
}

export function setExcusedAsPresent(value: boolean): void {
  try {
    localStorage.setItem("excusedAsPresent", String(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLateThresholdPercent(): number {
  try {
    const raw = localStorage.getItem("lateThresholdPercent");
    if (raw === null) return DEFAULT_LATE_THRESHOLD_PERCENT;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_LATE_THRESHOLD_PERCENT;
    return Math.max(0, Math.min(100, Math.round(parsed)));
  } catch {
    return DEFAULT_LATE_THRESHOLD_PERCENT;
  }
}

export function setLateThresholdPercent(value: number): void {
  try {
    const clamped = Math.max(0, Math.min(100, Math.round(value)));
    localStorage.setItem("lateThresholdPercent", String(clamped));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Determines whether a QR attendance scan is "present" or "late" based on the
 * configured percentage of lecture duration elapsed.
 */
export function computeAttendanceStatusFromLectureTime(
  date: string,
  lectureTime?: string,
  nowMs: number = Date.now(),
  thresholdPercent: number = getLateThresholdPercent()
): "present" | "late" {
  if (!lectureTime || thresholdPercent >= 100) return "present";
  const parts = lectureTime.split("-").map((p) => p.trim());
  if (parts.length !== 2) return "present";
  const [startStr, endStr] = parts;
  const startMs = new Date(`${date}T${startStr}:00`).getTime();
  const endMs = new Date(`${date}T${endStr}:00`).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return "present";
  }
  const elapsedPercent = ((nowMs - startMs) / (endMs - startMs)) * 100;
  return elapsedPercent >= thresholdPercent ? "late" : "present";
}

export function isAttendancePresent(
  status: Attendance["status"],
  excusedAsPresent: boolean
): boolean {
  return status === "present" || status === "late" || (excusedAsPresent && status === "excused");
}

export function calculateAttendanceRate(
  records: Attendance[],
  excusedAsPresent: boolean
): number {
  if (records.length === 0) return 0;
  const presentCount = records.filter((a) => isAttendancePresent(a.status, excusedAsPresent)).length;
  return presentCount / records.length;
}

export interface SubjectAttendanceSummary {
  subjectName: string;
  present: number;
  total: number;
  rate: number;
  belowThreshold: boolean;
  classesNeeded: number;
}

/**
 * Groups attendance records by subject and flags subjects below the threshold (default 75%).
 */
export function summarizeSubjectAttendance(
  records: ReadonlyArray<{ subjectName?: string; status: Attendance["status"] }>,
  excusedAsPresent: boolean,
  threshold: number = ATTENDANCE_WARNING_THRESHOLD
): SubjectAttendanceSummary[] {
  const bySubject = new Map<string, { present: number; total: number }>();
  for (const rec of records) {
    const key = rec.subjectName?.trim() || "General";
    const entry = bySubject.get(key) ?? { present: 0, total: 0 };
    entry.total += 1;
    if (isAttendancePresent(rec.status, excusedAsPresent)) entry.present += 1;
    bySubject.set(key, entry);
  }

  return Array.from(bySubject.entries())
    .map(([subjectName, { present, total }]) => {
      const rate = total > 0 ? Math.round((present / total) * 100) : 100;
      const belowThreshold = rate < threshold;
      const classesNeeded =
        belowThreshold && threshold < 100
          ? Math.max(0, Math.ceil((threshold * total - 100 * present) / (100 - threshold)))
          : 0;
      return { subjectName, present, total, rate, belowThreshold, classesNeeded };
    })
    .sort((a, b) => a.rate - b.rate || a.subjectName.localeCompare(b.subjectName));
}

/**
 * Starts each student at 100 behaviour points, applies Likert rating deltas,
 * deducts 1 point per late attendance and 2 points per blacklisted absence,
 * and clamps to [0, 100].
 */
export function calculateStudentBehaviourPoints(
  behaviourRecords: Behaviour[],
  attendanceRecords: Attendance[]
): number {
  const behaviourDelta = behaviourRecords.reduce(
    (sum, b) => sum + (BEHAVIOUR_LIKERT_SCALE[b.rating]?.delta ?? 0),
    0
  );
  const lateCount = attendanceRecords.filter((a) => a.status === "late").length;
  const blacklistAbsentCount = attendanceRecords.filter(
    (a) => a.status === "absent" && a.blacklistedAbsent
  ).length;
  const total =
    BASE_BEHAVIOUR_POINTS +
    behaviourDelta -
    lateCount * LATE_ATTENDANCE_PENALTY -
    blacklistAbsentCount * BLACKLIST_ABSENT_PENALTY;
  return Math.max(0, Math.min(BASE_BEHAVIOUR_POINTS, total));
}

interface StoredColumn {
  maxMarks?: number;
  type?: "auto" | "manual";
  autoSource?: string;
}

interface StoredMarksSheetConfig {
  sessional?: { columns?: StoredColumn[] };
  exams?: Array<{ maxMarks?: number }>;
}

/**
 * Returns total marks allocated in MarksSheet for non-task columns
 * (attendance, behaviour, manual sessional columns, and exams).
 */
export function getNonTaskMarksSheetTotal(classId: string): number {
  try {
    const raw = localStorage.getItem(`${MARKS_SHEET_STORAGE_KEY}-${classId}`);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { config?: StoredMarksSheetConfig };
    const cfg = parsed.config;
    if (!cfg) return 0;

    const sessionalNonTask = (cfg.sessional?.columns || []).reduce((sum, col) => {
      const isTaskAuto =
        col.type === "auto" &&
        col.autoSource !== "attendance" &&
        col.autoSource !== "behaviour";
      return isTaskAuto ? sum : sum + (Number(col.maxMarks) || 0);
    }, 0);

    const examsTotal = (cfg.exams || []).reduce(
      (sum, ex) => sum + (Number(ex.maxMarks) || 0),
      0
    );

    return sessionalNonTask + examsTotal;
  } catch {
    return 0;
  }
}
