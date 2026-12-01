export const MAX_TOTAL_MARKS = 100;
export const MAX_ATTENDANCE_BEHAVIOUR_MARKS = 50;
export const MARKS_SHEET_STORAGE_KEY = "markssheet-config";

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
