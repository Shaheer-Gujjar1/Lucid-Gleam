import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Clock, BookOpen, Pencil, X, Check } from "lucide-react";
import { toast } from "sonner";
import { Class, ClassSubject, LecturePeriod, getClass, updateClass } from "@/lib/db";

interface ClassScheduleProps {
  classId: string;
}

const SUBJECT_COLORS = [
  { name: "Forest", value: "bg-sage-panel text-foreground", preview: "bg-foreground/70" },
  { name: "Lime", value: "bg-primary/25 text-foreground", preview: "bg-primary" },
  { name: "Blue", value: "bg-[hsl(210,90%,50%)]/15 text-[hsl(210,90%,40%)] dark:text-[hsl(210,90%,70%)]", preview: "bg-[hsl(210,90%,50%)]" },
  { name: "Amber", value: "bg-[hsl(38,90%,50%)]/15 text-[hsl(38,90%,38%)] dark:text-[hsl(38,90%,68%)]", preview: "bg-[hsl(38,90%,50%)]" },
  { name: "Rose", value: "bg-destructive/15 text-destructive", preview: "bg-destructive" },
  { name: "Teal", value: "bg-[hsl(166,72%,36%)]/15 text-[hsl(166,72%,32%)] dark:text-[hsl(166,72%,62%)]", preview: "bg-[hsl(166,72%,36%)]" },
];

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fromMinutes(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function ClassSchedule({ classId }: ClassScheduleProps) {
  const [classData, setClassData] = useState<Class | null>(null);
  const [subjects, setSubjects] = useState<ClassSubject[]>([]);
  const [periods, setPeriods] = useState<LecturePeriod[]>([]);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [newSubjectColor, setNewSubjectColor] = useState(SUBJECT_COLORS[0].value);
  const [editingSubject, setEditingSubject] = useState<string | null>(null);
  const [editSubjectName, setEditSubjectName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadClass();
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [classId]);

  async function loadClass() {
    const data = await getClass(classId);
    if (data) {
      setClassData(data);
      setSubjects(data.subjects || []);
      setPeriods(data.lecturePeriods || []);
    }
    setLoading(false);
  }

  const persistSchedule = async (nextSubjects: ClassSubject[], nextPeriods: LecturePeriod[]) => {
    if (!classData) return;
    setSaveState("saving");
    try {
      const updated: Class = {
        ...classData,
        subjects: nextSubjects,
        lectureCount: nextPeriods.length,
        lecturePeriods: nextPeriods,
      };
      await updateClass(updated);
      setClassData(updated);
      setSaveState("saved");
    } catch {
      setSaveState("idle");
      toast.error("Failed to save schedule");
    }
  };

  const scheduleDebouncedSave = (nextSubjects: ClassSubject[], nextPeriods: LecturePeriod[]) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      persistSchedule(nextSubjects, nextPeriods);
    }, 400);
  };

  const addSubject = () => {
    const trimmed = newSubjectName.trim();
    if (!trimmed) {
      toast.error("Please enter a subject name");
      return;
    }
    if (subjects.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("Subject already exists");
      return;
    }

    const nextSubjects = [
      ...subjects,
      { id: crypto.randomUUID(), name: trimmed, color: newSubjectColor },
    ];
    setSubjects(nextSubjects);
    setNewSubjectName("");
    persistSchedule(nextSubjects, periods);
  };

  const removeSubject = (id: string) => {
    const nextSubjects = subjects.filter((s) => s.id !== id);
    const nextPeriods = periods.map((p) => (p.subjectId === id ? { ...p, subjectId: undefined } : p));
    setSubjects(nextSubjects);
    setPeriods(nextPeriods);
    persistSchedule(nextSubjects, nextPeriods);
  };

  const saveEditSubject = (id: string) => {
    const trimmed = editSubjectName.trim();
    if (!trimmed) {
      toast.error("Subject name cannot be empty");
      return;
    }
    const nextSubjects = subjects.map((s) => (s.id === id ? { ...s, name: trimmed } : s));
    setSubjects(nextSubjects);
    setEditingSubject(null);
    setEditSubjectName("");
    persistSchedule(nextSubjects, periods);
  };

  const addLecture = () => {
    const last = periods[periods.length - 1];
    const startMins = last ? Math.min(23 * 60 + 14, toMinutes(last.endTime) + 5) : 9 * 60;
    const endMins = Math.min(23 * 60 + 59, startMins + 45);

    const nextPeriods: LecturePeriod[] = [
      ...periods,
      {
        number: periods.length + 1,
        startTime: fromMinutes(startMins),
        endTime: fromMinutes(endMins),
      },
    ];
    setPeriods(nextPeriods);
    persistSchedule(subjects, nextPeriods);
  };

  const removeLecture = (index: number) => {
    const nextPeriods = periods
      .filter((_, i) => i !== index)
      .map((p, i) => ({ ...p, number: i + 1 }));
    setPeriods(nextPeriods);
    persistSchedule(subjects, nextPeriods);
  };

  const updatePeriod = (index: number, patch: Partial<LecturePeriod>, debounce = false) => {
    const current = periods[index];
    const updated = { ...current, ...patch };
    if (toMinutes(updated.endTime) <= toMinutes(updated.startTime)) {
      toast.error("End time must be after start time");
      return;
    }
    const nextPeriods = periods.map((p, i) => (i === index ? updated : p));
    setPeriods(nextPeriods);
    if (debounce) {
      scheduleDebouncedSave(subjects, nextPeriods);
    } else {
      persistSchedule(subjects, nextPeriods);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Mobile Deep Forest Schedule Summary Card */}
      <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/15 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              01 · Timetable
            </p>
            <h2 className="font-display text-lg font-extrabold tracking-tight mt-0.5">
              {periods.length} {periods.length === 1 ? "Lecture" : "Lectures"} · {subjects.length} {subjects.length === 1 ? "Subject" : "Subjects"}
            </h2>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={addLecture}
            className="shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 gap-1 px-3.5 h-9 text-xs font-bold"
          >
            <Plus className="h-3.5 w-3.5" />
            Lecture
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">Changes save automatically.</p>
        {saveState !== "idle" && (
          <Badge variant="outline" className="text-[11px] font-mono">
            {saveState === "saving" ? "Saving..." : "Saved"}
          </Badge>
        )}
      </div>

      {/* Subjects Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <BookOpen className="h-4 w-4" />
            Subjects
          </CardTitle>
          <CardDescription>
            Add subjects taught in this class, then optionally link them to lectures below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {subjects.map((subject) => (
              <div key={subject.id} className="flex items-center gap-1">
                {editingSubject === subject.id ? (
                  <div className="flex items-center gap-1">
                    <Input
                      value={editSubjectName}
                      onChange={(e) => setEditSubjectName(e.target.value)}
                      className="h-8 w-36"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveEditSubject(subject.id);
                        if (e.key === "Escape") setEditingSubject(null);
                      }}
                    />
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => saveEditSubject(subject.id)}>
                      <Check className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditingSubject(null)}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline" className={`text-xs py-1.5 px-3 border-border/60 ${subject.color || ""}`}>
                    {subject.name}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSubject(subject.id);
                        setEditSubjectName(subject.name);
                      }}
                      className="ml-2 hover:opacity-70 transition-opacity"
                      aria-label={`Edit ${subject.name}`}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSubject(subject.id)}
                      className="ml-1.5 hover:text-destructive transition-colors"
                      aria-label={`Remove ${subject.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </Badge>
                )}
              </div>
            ))}
            {subjects.length === 0 && (
              <p className="text-sm text-muted-foreground">No subjects added yet.</p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-border/60">
            <Input
              placeholder="Subject name (e.g., Mathematics)"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addSubject()}
              className="flex-1"
            />
            <Select value={newSubjectColor} onValueChange={setNewSubjectColor}>
              <SelectTrigger className="w-full sm:w-[130px]">
                <SelectValue placeholder="Color" />
              </SelectTrigger>
              <SelectContent>
                {SUBJECT_COLORS.map((color) => (
                  <SelectItem key={color.value} value={color.value}>
                    <div className="flex items-center gap-2">
                      <div className={`h-3 w-3 rounded-full ${color.preview}`} />
                      {color.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={addSubject} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Add Subject
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Lecture Periods Section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4" />
              Lecture Schedule
            </CardTitle>
            <CardDescription className="mt-1">
              Set timings and optionally assign a subject to each lecture.
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={addLecture} className="gap-1.5 shrink-0">
            <Plus className="h-3.5 w-3.5" />
            Add Lecture
          </Button>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {periods.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No lectures added yet. Click &ldquo;Add Lecture&rdquo; to add your first period.
            </p>
          ) : (
            periods.map((period, index) => (
              <div
                key={period.number}
                className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3.5 sm:p-3 rounded-2xl sm:rounded-xl border border-border/70 bg-card sm:bg-muted/30 shadow-2xs sm:shadow-none"
              >
                <div className="flex items-center justify-between sm:contents">
                  <span className="inline-flex items-center rounded-full bg-sidebar text-primary sm:bg-transparent sm:text-muted-foreground px-2.5 py-1 sm:p-0 text-[11px] sm:text-xs font-semibold font-mono sm:min-w-[78px]">
                    Lecture {String(period.number).padStart(2, "0")}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="sm:hidden h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                    onClick={() => removeLecture(index)}
                    aria-label={`Remove Lecture ${period.number}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="time"
                    value={period.startTime}
                    onChange={(e) => updatePeriod(index, { startTime: e.target.value }, true)}
                    className="flex-1 sm:flex-none sm:w-[120px] h-9 text-xs tabular-nums"
                  />
                  <span className="text-xs text-muted-foreground shrink-0">to</span>
                  <Input
                    type="time"
                    value={period.endTime}
                    onChange={(e) => updatePeriod(index, { endTime: e.target.value }, true)}
                    className="flex-1 sm:flex-none sm:w-[120px] h-9 text-xs tabular-nums"
                  />
                </div>
                <Select
                  value={period.subjectId || "none"}
                  onValueChange={(v) => updatePeriod(index, { subjectId: v === "none" ? undefined : v })}
                >
                  <SelectTrigger className="h-9 sm:flex-1 text-xs">
                    <SelectValue placeholder="Assign subject (optional)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No subject</SelectItem>
                    {subjects.map((sub) => (
                      <SelectItem key={sub.id} value={sub.id}>
                        {sub.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden sm:inline-flex h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                  onClick={() => removeLecture(index)}
                  aria-label={`Remove Lecture ${period.number}`}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
