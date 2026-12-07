import { useEffect, useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { ChevronLeft, ChevronRight, Calendar, MessageSquare, BookOpen, Clock, Plus, AlertCircle, Search } from "lucide-react";
import { toast } from "sonner";
import {
  Student,
  Behaviour,
  BehaviourRating,
  Class,
  ClassSubject,
  LecturePeriod,
  getStudentsByClass,
  getBehaviourByDate,
  upsertBehaviour,
  getBehaviourLecturesForDate,
  getClass,
  getBehaviourByClass,
  getAttendanceByClass,
  Attendance,
} from "@/lib/db";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  BEHAVIOUR_LIKERT_SCALE,
  BASE_BEHAVIOUR_POINTS,
  MAX_BEHAVIOUR_COMMENT_LENGTH,
  calculateStudentBehaviourPoints,
  validateBehaviourComment,
} from "@/lib/marksBudget";
import { emitDataChange, subscribeToDataChanges } from "@/lib/dataEvents";
import { getSafeErrorMessage } from "@/lib/utils";
import { Switch } from "@/components/ui/switch";
import {
  setBehaviourHistoryVisible,
  subscribeToBehaviourHistoryVisibility,
  syncBehaviourEntry,
} from "@/lib/studentNotificationsAndBlacklist";

interface ClassBehaviourProps {
  classId: string;
}

const RATING_OPTIONS: {
  value: BehaviourRating;
  label: string;
  shortLabel: string;
  color: string;
  activeColor: string;
}[] = [
  {
    value: "excellent",
    label: BEHAVIOUR_LIKERT_SCALE.excellent.label,
    shortLabel: "Exc",
    color: "bg-chart-1/20 text-chart-1",
    activeColor: "bg-chart-1 text-white border-chart-1",
  },
  {
    value: "good",
    label: BEHAVIOUR_LIKERT_SCALE.good.label,
    shortLabel: "Good",
    color: "bg-chart-2/20 text-chart-2",
    activeColor: "bg-primary text-primary-foreground border-primary",
  },
  {
    value: "satisfactory",
    label: BEHAVIOUR_LIKERT_SCALE.satisfactory.label,
    shortLabel: "Sat",
    color: "bg-muted text-muted-foreground",
    activeColor: "bg-sidebar text-sidebar-foreground border-sidebar-border",
  },
  {
    value: "needs_improvement",
    label: BEHAVIOUR_LIKERT_SCALE.needs_improvement.label,
    shortLabel: "Needs",
    color: "bg-chart-3/20 text-chart-3",
    activeColor: "bg-amber-500 text-white border-amber-500",
  },
  {
    value: "poor",
    label: BEHAVIOUR_LIKERT_SCALE.poor.label,
    shortLabel: "Poor",
    color: "bg-destructive/20 text-destructive",
    activeColor: "bg-destructive text-destructive-foreground border-destructive",
  },
];

function formatDateForInput(date: Date): string {
  return date.toISOString().split("T")[0];
}

function formatDateDisplay(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function getCurrentTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function ClassBehaviour({ classId }: ClassBehaviourProps) {
  const [classData, setClassData] = useState<Class | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedDate, setSelectedDate] = useState(formatDateForInput(new Date()));
  const [selectedLecture, setSelectedLecture] = useState<number>(1);
  const [selectedSubject, setSelectedSubject] = useState<ClassSubject | null>(null);
  const [lectureTime, setLectureTime] = useState<string>(getCurrentTime());
  const [existingLectures, setExistingLectures] = useState<number[]>([]);
  const [behaviour, setBehaviour] = useState<Record<string, { rating: BehaviourRating; comments: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [studentSearch, setStudentSearch] = useState("");
  const [allBehaviour, setAllBehaviour] = useState<Behaviour[]>([]);
  const [allAttendance, setAllAttendance] = useState<Attendance[]>([]);
  const [showHistoryToStudents, setShowHistoryToStudents] = useState(true);

  useEffect(() => {
    return subscribeToBehaviourHistoryVisibility(classId, setShowHistoryToStudents);
  }, [classId]);

  // Derived values from schedule
  const subjects = classData?.subjects || [];
  const hasSubjects = subjects.length > 0;
  const lecturePeriods = classData?.lecturePeriods || [];
  const lectureCount = lecturePeriods.length;
  const hasSchedule = lectureCount > 0;

  // Filter students by search
  const filteredStudents = useMemo(() => {
    if (!studentSearch.trim()) return students;
    const searchLower = studentSearch.toLowerCase();
    return students.filter(s => s.name.toLowerCase().includes(searchLower));
  }, [students, studentSearch]);

  useEffect(() => {
    loadInitialData();
    const unsubscribe = subscribeToDataChanges((event) => {
      if (event.type === "attendance" || event.type === "behaviour") {
        Promise.all([getBehaviourByClass(classId), getAttendanceByClass(classId)]).then(
          ([behAll, attAll]) => {
            setAllBehaviour(behAll);
            setAllAttendance(attAll);
          }
        );
      }
    });
    return unsubscribe;
  }, [classId]);

  useEffect(() => {
    if (students.length > 0 && classData) {
      loadLecturesAndBehaviour();
    }
  }, [selectedDate, students, classData]);

  useEffect(() => {
    if (students.length > 0 && classData) {
      loadBehaviour();
    }
  }, [selectedLecture, selectedSubject]);

  async function loadInitialData() {
    const [studentsData, classInfo, behAll, attAll] = await Promise.all([
      getStudentsByClass(classId),
      getClass(classId),
      getBehaviourByClass(classId),
      getAttendanceByClass(classId),
    ]);
    setAllBehaviour(behAll);
    setAllAttendance(attAll);
    
    setStudents(studentsData.sort((a, b) => a.name.localeCompare(b.name)));
    setClassData(classInfo || null);
    
    // Auto-select first subject if available
    if (classInfo?.subjects && classInfo.subjects.length > 0) {
      setSelectedSubject(classInfo.subjects[0]);
    }
    
    // Set initial lecture time from schedule if available
    if (classInfo?.lecturePeriods && classInfo.lecturePeriods.length > 0) {
      setLectureTime(classInfo.lecturePeriods[0].startTime);
    }
    
    setLoading(false);
  }

  async function loadLecturesAndBehaviour() {
    const lectures = await getBehaviourLecturesForDate(classId, selectedDate, selectedSubject?.id);
    setExistingLectures(lectures);
    
    // Auto-select first existing lecture or default to 1
    if (lectures.length > 0 && !lectures.includes(selectedLecture)) {
      setSelectedLecture(lectures[0]);
    }
    
    await loadBehaviour();
  }

  async function loadBehaviour() {
    const records = await getBehaviourByDate(classId, selectedDate, selectedLecture, selectedSubject?.id);
    const map: Record<string, { rating: BehaviourRating; comments: string }> = {};
    
    // Initialize all students with default "satisfactory"
    students.forEach(s => {
      map[s.id] = { rating: "satisfactory", comments: "" };
    });
    
    // Override with saved records
    records.forEach(r => {
      map[r.studentId] = { rating: r.rating, comments: r.comments || "" };
    });
    
    setBehaviour(map);
    
    // Set time from first record if exists, or from schedule
    if (records.length > 0 && records[0].time) {
      setLectureTime(records[0].time);
    } else if (lecturePeriods[selectedLecture - 1]) {
      setLectureTime(lecturePeriods[selectedLecture - 1].startTime);
    }
  }

  const handleRatingChange = async (studentId: string, rating: BehaviourRating) => {
    setSaving(prev => ({ ...prev, [studentId]: true }));
    const current = behaviour[studentId] || { rating: "satisfactory", comments: "" };
    setBehaviour(prev => ({ ...prev, [studentId]: { ...current, rating } }));
    
    try {
      await upsertBehaviour(
        classId,
        studentId,
        selectedDate,
        selectedLecture,
        rating,
        lectureTime,
        selectedSubject?.id,
        selectedSubject?.name,
        current.comments
      );
      
      // Refresh existing lectures & live student behaviour points
      const [lectures, behAll] = await Promise.all([
        getBehaviourLecturesForDate(classId, selectedDate, selectedSubject?.id),
        getBehaviourByClass(classId),
      ]);
      setExistingLectures(lectures);
      setAllBehaviour(behAll);
      const targetStudent = students.find((s) => s.id === studentId);
      if (targetStudent?.email) {
        syncBehaviourEntry({
          classId,
          studentEmail: targetStudent.email,
          date: selectedDate,
          lectureNumber: selectedLecture,
          subjectName: selectedSubject?.name,
          rating,
          delta: BEHAVIOUR_LIKERT_SCALE[rating].delta,
          comments: current.comments || undefined,
        });
      }
      emitDataChange("behaviour", "update", classId);
      
      toast.success("Behaviour saved");
    } catch (error) {
      toast.error("Failed to save behaviour");
    } finally {
      setSaving(prev => ({ ...prev, [studentId]: false }));
    }
  };

  const handleCommentsChange = (studentId: string, comments: string) => {
    const capped = comments.slice(0, MAX_BEHAVIOUR_COMMENT_LENGTH);
    const current = behaviour[studentId] || { rating: "satisfactory" as BehaviourRating, comments: "" };
    setBehaviour(prev => ({ ...prev, [studentId]: { ...current, comments: capped } }));
  };

  const saveComments = async (studentId: string): Promise<boolean> => {
    const current = behaviour[studentId] || { rating: "satisfactory" as BehaviourRating, comments: "" };
    const check = validateBehaviourComment(current.comments);
    if (!check.valid) {
      toast.error(check.error || "Invalid comment");
      return false;
    }

    setSaving(prev => ({ ...prev, [studentId]: true }));
    try {
      await upsertBehaviour(
        classId,
        studentId,
        selectedDate,
        selectedLecture,
        current.rating,
        lectureTime,
        selectedSubject?.id,
        selectedSubject?.name,
        check.sanitized
      );
      const targetStudent = students.find((s) => s.id === studentId);
      if (targetStudent?.email) {
        syncBehaviourEntry({
          classId,
          studentEmail: targetStudent.email,
          date: selectedDate,
          lectureNumber: selectedLecture,
          subjectName: selectedSubject?.name,
          rating: current.rating,
          delta: BEHAVIOUR_LIKERT_SCALE[current.rating].delta,
          comments: check.sanitized || undefined,
        });
      }
      toast.success("Comments saved");
      return true;
    } catch (error) {
      toast.error(getSafeErrorMessage(error, "Failed to save comments"));
      return false;
    } finally {
      setSaving(prev => ({ ...prev, [studentId]: false }));
    }
  };

  const handleLectureChange = (lectureNum: number) => {
    setSelectedLecture(lectureNum);
    // Auto-set time from schedule
    const periodTime = lecturePeriods[lectureNum - 1]?.startTime;
    if (periodTime) {
      setLectureTime(periodTime);
    }
  };

  const startNewLecture = () => {
    // Find next available lecture number
    const availableLectures = Array.from({ length: lectureCount }, (_, i) => i + 1);
    const nextLecture = availableLectures.find(l => !existingLectures.includes(l)) || selectedLecture + 1;
    setSelectedLecture(Math.min(nextLecture, lectureCount));
    
    // Set time from schedule if available
    const periodTime = lecturePeriods[nextLecture - 1]?.startTime;
    setLectureTime(periodTime || getCurrentTime());
    setBehaviour({});
  };

  const changeDate = (days: number) => {
    const date = new Date(selectedDate);
    date.setDate(date.getDate() + days);
    setSelectedDate(formatDateForInput(date));
    setSelectedLecture(1);
    // Reset time from schedule
    const periodTime = lecturePeriods[0]?.startTime;
    setLectureTime(periodTime || getCurrentTime());
  };

  const getRatingColor = (rating?: BehaviourRating) => {
    return RATING_OPTIONS.find(r => r.value === rating)?.color || "bg-muted";
  };

  const getStats = () => {
    const values = Object.values(behaviour);
    return {
      excellent: values.filter(b => b.rating === "excellent").length,
      good: values.filter(b => b.rating === "good").length,
      satisfactory: values.filter(b => b.rating === "satisfactory").length,
      needs_improvement: values.filter(b => b.rating === "needs_improvement").length,
      poor: values.filter(b => b.rating === "poor").length,
    };
  };

  const getLectureTimeDisplay = (lectureNum: number): string => {
    const period = lecturePeriods[lectureNum - 1];
    if (period) {
      return `${period.startTime} - ${period.endTime}`;
    }
    return "";
  };

  const getLectureSubjectName = (lectureNum: number): string => {
    const subjectId = lecturePeriods[lectureNum - 1]?.subjectId;
    if (!subjectId) return "";
    return subjects.find((s) => s.id === subjectId)?.name || "";
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (students.length === 0) {
    return (
      <Card className="border-dashed border-2">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <p className="text-lg text-muted-foreground">
            Add students first to track behaviour.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!hasSchedule) {
    return (
      <Card className="border-dashed border-2">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-lg text-muted-foreground text-center">
            No lecture schedule configured.
          </p>
          <p className="text-sm text-muted-foreground text-center mt-2">
            Go to the "Schedule" tab to add subjects and lecture timings first.
          </p>
        </CardContent>
      </Card>
    );
  }

  const stats = getStats();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
        <div>
          <Label htmlFor="show-beh-history" className="text-sm font-medium">
            Show Behaviour History to Students
          </Label>
          <p className="text-xs text-muted-foreground">
            Allow students to view their lecture-by-lecture behaviour points &amp; remarks.
          </p>
        </div>
        <Switch
          id="show-beh-history"
          checked={showHistoryToStudents}
          onCheckedChange={(checked) => {
            setShowHistoryToStudents(checked);
            setBehaviourHistoryVisible(classId, checked);
            toast.success(
              checked
                ? "Behaviour history is now visible to students"
                : "Behaviour history hidden from students"
            );
          }}
        />
      </div>

      {/* Setup Alert */}
      {!hasSubjects && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            <span className="font-medium">Tip:</span> Go to the "Schedule" tab to add subjects and configure lecture timings for this class.
          </AlertDescription>
        </Alert>
      )}

      {/* Subject Selection (if multiple subjects) */}
      {hasSubjects && (
        <div className="flex flex-wrap gap-2">
          {subjects.map((subject) => (
            <Button
              key={subject.id}
              variant={selectedSubject?.id === subject.id ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedSubject(subject)}
              className={selectedSubject?.id === subject.id ? "" : subject.color}
            >
              <BookOpen className="h-4 w-4 mr-2" />
              {subject.name}
            </Button>
          ))}
        </div>
      )}

      {/* Date & Lecture Navigation */}
      <div className="flex flex-col gap-4">
        {/* Date Row */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => changeDate(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-auto"
              />
            </div>
            <Button variant="outline" size="icon" onClick={() => changeDate(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Lecture & Time Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-4">
            {/* Lecture Selector */}
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-muted-foreground shrink-0" />
              <Select
                value={String(selectedLecture)}
                onValueChange={(v) => handleLectureChange(Number(v))}
              >
                <SelectTrigger className="w-full sm:w-[260px]">
                  <SelectValue placeholder="Select lecture" />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: lectureCount }, (_, i) => i + 1).map((num) => {
                    const subjectName = getLectureSubjectName(num);
                    return (
                      <SelectItem key={num} value={String(num)}>
                        <div className="flex items-center gap-2">
                          <span className="shrink-0">
                            Lecture {num}{subjectName ? ` · ${subjectName}` : ""}
                          </span>
                          {existingLectures.includes(num) && <span className="text-chart-1 shrink-0">✓</span>}
                          {getLectureTimeDisplay(num) && (
                            <span className="text-xs text-muted-foreground truncate hidden sm:inline">
                              {getLectureTimeDisplay(num)}
                            </span>
                          )}
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Time Input */}
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground shrink-0" />
              <Input
                type="time"
                value={lectureTime}
                onChange={(e) => setLectureTime(e.target.value)}
                className="w-full sm:w-[120px]"
              />
            </div>
          </div>

          {/* Existing Lectures Indicator & New Button */}
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            {existingLectures.length > 0 && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span className="hidden sm:inline">Recorded:</span>
                {existingLectures.map((l) => (
                  <Button
                    key={l}
                    variant={l === selectedLecture ? "default" : "outline"}
                    size="sm"
                    className="h-6 w-6 p-0 text-xs"
                    onClick={() => handleLectureChange(l)}
                  >
                    {l}
                  </Button>
                ))}
              </div>
            )}

            {/* New Lecture Button */}
            <Button variant="outline" onClick={startNewLecture} className="gap-2 shrink-0">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New Lecture</span>
              <span className="sm:hidden">New</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-2 sm:gap-4 grid-cols-3 sm:grid-cols-5">
        <Card className="border-none shadow">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-lg sm:text-2xl font-bold text-chart-1">{stats.excellent}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground">Excellent</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-lg sm:text-2xl font-bold text-chart-2">{stats.good}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground">Good</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-lg sm:text-2xl font-bold text-muted-foreground">{stats.satisfactory}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground">Satisfactory</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-lg sm:text-2xl font-bold text-chart-3">{stats.needs_improvement}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground">Needs Work</p>
          </CardContent>
        </Card>
        <Card className="border-none shadow">
          <CardContent className="p-2 sm:p-4 text-center">
            <p className="text-lg sm:text-2xl font-bold text-destructive">{stats.poor}</p>
            <p className="text-[10px] sm:text-xs text-muted-foreground">Poor</p>
          </CardContent>
        </Card>
      </div>

      {/* Behaviour Table */}
      <Card className="border-none shadow-lg">
        <CardHeader>
          <CardTitle className="text-card-foreground flex flex-col sm:flex-row sm:items-center gap-2">
            <span>{formatDateDisplay(selectedDate)}</span>
            <div className="flex items-center gap-2 text-sm font-normal">
              <Badge variant="secondary">
                Lecture {selectedLecture}
                {getLectureTimeDisplay(selectedLecture) && ` (${getLectureTimeDisplay(selectedLecture)})`}
              </Badge>
              {selectedSubject && (
                <Badge className={selectedSubject.color}>
                  {selectedSubject.name}
                </Badge>
              )}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* Student Search */}
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search students..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>
          {/* Mobile Student Behaviour Cards */}
          <div className="md:hidden space-y-3">
            {filteredStudents.map((student) => {
              const record = behaviour[student.id] || { rating: "satisfactory", comments: "" };
              const isSaving = saving[student.id];
              const isExpanded = expandedComments[student.id];
              const studentPoints = calculateStudentBehaviourPoints(
                allBehaviour.filter((b) => b.studentId === student.id),
                allAttendance.filter((a) => a.studentId === student.id)
              );

              return (
                <div key={student.id} className="rounded-2xl border border-border bg-card p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {student.photo ? (
                        <img src={student.photo} alt={student.name} className="h-9 w-9 rounded-full object-cover shrink-0" />
                      ) : (
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                          {student.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="font-semibold text-sm text-foreground truncate">{student.name}</span>
                    </div>
                    <Badge variant="outline" className="font-mono text-xs tabular-nums shrink-0">
                      {studentPoints} / {BASE_BEHAVIOUR_POINTS}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5" role="group" aria-label={`Behaviour rating for ${student.name}`}>
                    {RATING_OPTIONS.map((opt) => {
                      const isActive = record.rating === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                              navigator.vibrate(10);
                            }
                            handleRatingChange(student.id, opt.value);
                          }}
                          aria-label={opt.label}
                          aria-pressed={isActive}
                          className={`min-h-[40px] rounded-xl border px-1 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-50 ${
                            isActive
                              ? `${opt.activeColor} shadow-xs`
                              : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  {isExpanded ? (
                    <div className="space-y-1.5">
                      <Textarea
                        value={record.comments}
                        maxLength={MAX_BEHAVIOUR_COMMENT_LENGTH}
                        onChange={(e) => handleCommentsChange(student.id, e.target.value)}
                        placeholder="Plain text note (max 80 chars)..."
                        className="min-h-[60px] text-sm"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                          {record.comments.length}/{MAX_BEHAVIOUR_COMMENT_LENGTH}
                        </span>
                        <Button
                          size="sm"
                          onClick={async () => {
                            const ok = await saveComments(student.id);
                            if (ok) {
                              setExpandedComments((prev) => ({ ...prev, [student.id]: false }));
                            }
                          }}
                          disabled={isSaving}
                        >
                          Save Note
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start text-xs text-muted-foreground"
                      onClick={() => setExpandedComments((prev) => ({ ...prev, [student.id]: true }))}
                    >
                      <MessageSquare className="h-3.5 w-3.5 mr-1.5 shrink-0" />
                      <span className="truncate">{record.comments || "Add behaviour comment"}</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead className="w-[110px]">Points</TableHead>
                <TableHead className="w-[230px]">Behaviour (Likert)</TableHead>
                <TableHead>Comments</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredStudents.map((student) => {
                const record = behaviour[student.id] || { rating: "satisfactory", comments: "" };
                const isSaving = saving[student.id];
                const isExpanded = expandedComments[student.id];
                const studentPoints = calculateStudentBehaviourPoints(
                  allBehaviour.filter((b) => b.studentId === student.id),
                  allAttendance.filter((a) => a.studentId === student.id)
                );
                
                return (
                  <TableRow key={student.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        {student.photo ? (
                          <img
                            src={student.photo}
                            alt={student.name}
                            className="h-8 w-8 rounded-full object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
                            {student.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <span className="font-medium text-foreground">{student.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono text-xs tabular-nums">
                        {studentPoints} / {BASE_BEHAVIOUR_POINTS}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={record.rating}
                        onValueChange={(value) => handleRatingChange(student.id, value as BehaviourRating)}
                        disabled={isSaving}
                      >
                        <SelectTrigger className={`w-[220px] ${getRatingColor(record.rating)}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {RATING_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isExpanded ? (
                          <div className="flex-1 flex flex-col gap-1.5">
                            <div className="flex gap-2">
                              <Textarea
                                value={record.comments}
                                maxLength={MAX_BEHAVIOUR_COMMENT_LENGTH}
                                onChange={(e) => handleCommentsChange(student.id, e.target.value)}
                                placeholder="Plain text note (max 80 chars)..."
                                className="min-h-[60px] text-sm"
                              />
                              <Button
                                size="sm"
                                onClick={async () => {
                                  const ok = await saveComments(student.id);
                                  if (ok) {
                                    setExpandedComments(prev => ({ ...prev, [student.id]: false }));
                                  }
                                }}
                                disabled={isSaving}
                              >
                                Save
                              </Button>
                            </div>
                            <span className="text-[11px] font-mono text-muted-foreground text-right tabular-nums">
                              {record.comments.length}/{MAX_BEHAVIOUR_COMMENT_LENGTH}
                            </span>
                          </div>
                        ) : (
                          <>
                            {record.comments ? (
                              <Badge 
                                variant="secondary" 
                                className="cursor-pointer max-w-[200px] truncate"
                                onClick={() => setExpandedComments(prev => ({ ...prev, [student.id]: true }))}
                              >
                                {record.comments}
                              </Badge>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-muted-foreground"
                                onClick={() => setExpandedComments(prev => ({ ...prev, [student.id]: true }))}
                              >
                                <MessageSquare className="h-4 w-4 mr-1" />
                                Add comment
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}