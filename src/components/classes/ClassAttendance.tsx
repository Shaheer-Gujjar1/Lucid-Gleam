import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { LoadMoreBar } from "@/components/ui/load-more-bar";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ChevronLeft, ChevronRight, Calendar, Clock, QrCode, AlertCircle, Search, RefreshCw, CheckCircle2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  Student,
  Attendance,
  Class,
  getStudentsByClass,
  getAttendanceByDate,
  upsertAttendance,
  getClass,
} from "@/lib/db";
import { emitDataChange } from "@/lib/dataEvents";
import { getMonogram } from "@/lib/utils";
import { getDuplicateNameStudentIds, getStudentDisplayName } from "@/lib/studentUtils";
import {
  QR_EXPIRY_SECONDS,
  AttendanceQrToken,
  AttendanceScan,
  createAttendanceQrToken,
  invalidateAttendanceQrToken,
  subscribeToAttendanceQrToken,
  subscribeToAttendanceScans,
} from "@/lib/qrEnrollment";
import { getLateThresholdPercent } from "@/lib/marksBudget";
import {
  StudentBlacklist,
  recordBlacklistLectureAbsence,
  subscribeToClassBlacklists,
} from "@/lib/studentNotificationsAndBlacklist";

interface ClassAttendanceProps {
  classId: string;
}

function formatDateForInput(date: Date): string {
  return date.toISOString().split("T")[0];
}

function formatDateDisplay(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function ClassAttendance({ classId }: ClassAttendanceProps) {
  const [classData, setClassData] = useState<Class | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedDate, setSelectedDate] = useState(formatDateForInput(new Date()));
  const [selectedLecture, setSelectedLecture] = useState<number>(1);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, Attendance["status"]>>({});
  const [blacklistedAbsentMap, setBlacklistedAbsentMap] = useState<Record<string, boolean>>({});
  const [blacklists, setBlacklists] = useState<StudentBlacklist[]>([]);
  const [scans, setScans] = useState<AttendanceScan[]>([]);
  const [loading, setLoading] = useState(true);
  const [studentSearch, setStudentSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);

  const [isQrDialogOpen, setIsQrDialogOpen] = useState(false);
  const [activeQr, setActiveQr] = useState<AttendanceQrToken | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(QR_EXPIRY_SECONDS);
  const rotatingRef = useRef(false);
  const sessionStartedAtRef = useRef(Date.now());
  const toastedScanIdsRef = useRef<Set<string>>(new Set());

  const subjects = classData?.subjects || [];
  const lecturePeriods = classData?.lecturePeriods || [];
  const hasSchedule = lecturePeriods.length > 0;

  const selectedPeriod = lecturePeriods[selectedLecture - 1];
  const selectedSubject = selectedPeriod?.subjectId
    ? subjects.find((s) => s.id === selectedPeriod.subjectId)
    : undefined;

  const loadInitialData = useCallback(async () => {
    const [studentsData, classInfo] = await Promise.all([
      getStudentsByClass(classId),
      getClass(classId),
    ]);
    setStudents(studentsData.sort((a, b) => a.name.localeCompare(b.name)));
    setClassData(classInfo || null);
    setLoading(false);
  }, [classId]);

  const loadAttendanceRecords = useCallback(async () => {
    const records = await getAttendanceByDate(classId, selectedDate, selectedLecture);
    const map: Record<string, Attendance["status"]> = {};
    const blMap: Record<string, boolean> = {};
    records.forEach((r) => {
      map[r.studentId] = r.status;
      if (r.blacklistedAbsent) {
        blMap[r.studentId] = true;
      }
    });
    setAttendanceMap(map);
    setBlacklistedAbsentMap(blMap);
  }, [classId, selectedDate, selectedLecture]);

  useEffect(() => {
    loadInitialData();
    const unsubBl = subscribeToClassBlacklists(classId, setBlacklists);
    return unsubBl;
  }, [classId, loadInitialData]);

  // Enforce active subject blacklists: forced mark as absent (-2 behaviour pts)
  useEffect(() => {
    if (!classData || students.length === 0 || blacklists.length === 0) return;
    const currentSubjectId = selectedSubject?.id ?? "__general__";
    const lectureKey = `${selectedDate}_${selectedLecture}`;

    const enforce = async () => {
      let changed = false;
      for (const ban of blacklists) {
        if (!ban.active || ban.consumedLectureKeys.length >= ban.totalLectures) continue;
        if (ban.subjectId !== currentSubjectId && ban.subjectId !== "__general__") continue;

        const student = students.find(
          (s) =>
            s.id === ban.studentId ||
            (s.email && s.email.toLowerCase() === ban.studentEmail.toLowerCase())
        );
        if (!student) continue;

        if (!ban.consumedLectureKeys.includes(lectureKey)) {
          await upsertAttendance(
            classId,
            student.id,
            selectedDate,
            selectedLecture,
            "absent",
            selectedPeriod?.startTime,
            selectedSubject?.id,
            selectedSubject?.name,
            ban.reason ? `Blacklisted: ${ban.reason}` : "Blacklisted",
            true
          );
          recordBlacklistLectureAbsence(ban.id, lectureKey);
          changed = true;
        }
      }
      if (changed) {
        await loadAttendanceRecords();
        emitDataChange("attendance", "update", classId);
      }
    };
    void enforce();
  }, [
    classId,
    classData,
    students,
    blacklists,
    selectedDate,
    selectedLecture,
    selectedSubject?.id,
    selectedSubject?.name,
    selectedPeriod?.startTime,
    loadAttendanceRecords,
  ]);

  useEffect(() => {
    if (classData) {
      loadAttendanceRecords();
    }
  }, [classData, loadAttendanceRecords]);

  // Subscribe to live QR attendance scans for the selected date & lecture
  useEffect(() => {
    const unsub = subscribeToAttendanceScans(classId, selectedDate, selectedLecture, async (liveScans) => {
      setScans(liveScans);
      let updated = false;
      for (const scan of liveScans) {
        if (scan.createdAt >= sessionStartedAtRef.current && !toastedScanIdsRef.current.has(scan.id)) {
          toastedScanIdsRef.current.add(scan.id);
          const statusLabel = scan.status === "late" ? "Late" : "Present";
          toast.success(`${scan.studentName || scan.studentEmail} marked ${statusLabel}`);
        }
        const matchedStudent = students.find(
          (s) => s.email?.trim().toLowerCase() === scan.studentEmail.toLowerCase()
        );
        const scanStatus = scan.status ?? "present";
        if (matchedStudent && attendanceMap[matchedStudent.id] !== scanStatus) {
          await upsertAttendance(
            classId,
            matchedStudent.id,
            selectedDate,
            selectedLecture,
            scanStatus,
            selectedPeriod?.startTime,
            selectedSubject?.id,
            selectedSubject?.name
          );
          updated = true;
        }
      }
      if (updated) {
        await loadAttendanceRecords();
        emitDataChange("attendance", "update", classId);
      }
    });
    return unsub;
  }, [classId, selectedDate, selectedLecture, students, attendanceMap, selectedPeriod?.startTime, selectedSubject?.id, selectedSubject?.name, loadAttendanceRecords]);

  const generateFreshQr = useCallback(
    (previousToken?: string) => {
      if (rotatingRef.current) return;
      rotatingRef.current = true;
      try {
        if (previousToken) {
          invalidateAttendanceQrToken(previousToken);
        }
        const next = createAttendanceQrToken({
          classId,
          className: classData?.name || "Class",
          date: selectedDate,
          lectureNumber: selectedLecture,
          subjectId: selectedSubject?.id,
          subjectName: selectedSubject?.name,
          lectureTime: selectedPeriod
            ? `${selectedPeriod.startTime} - ${selectedPeriod.endTime}`
            : undefined,
          lateThresholdPercent: getLateThresholdPercent(),
        });
        setActiveQr(next);
        setSecondsLeft(QR_EXPIRY_SECONDS);
      } finally {
        rotatingRef.current = false;
      }
    },
    [
      classId,
      classData?.name,
      selectedDate,
      selectedLecture,
      selectedSubject?.id,
      selectedSubject?.name,
      selectedPeriod,
    ]
  );

  // Manage 40s expiry countdown & single-use invalidation while Attendance QR modal is open
  useEffect(() => {
    if (!isQrDialogOpen) {
      if (activeQr) {
        invalidateAttendanceQrToken(activeQr.token);
        setActiveQr(null);
      }
      rotatingRef.current = false;
      return;
    }

    if (!activeQr) {
      generateFreshQr();
      return;
    }

    const unsubToken = subscribeToAttendanceQrToken(activeQr.token, () => {
      if (rotatingRef.current) return;
      generateFreshQr();
    });

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((activeQr.expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        clearInterval(interval);
        generateFreshQr(activeQr.token);
      }
    }, 500);

    return () => {
      unsubToken();
      clearInterval(interval);
    };
  }, [isQrDialogOpen, activeQr, generateFreshQr]);

  const changeDate = (days: number) => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() + days);
    setSelectedDate(formatDateForInput(current));
  };

  const duplicateNameIds = getDuplicateNameStudentIds(students);
  const filteredStudents = useMemo(() => {
    if (!studentSearch.trim()) return students;
    const q = studentSearch.toLowerCase();
    return students.filter((s) => s.name.toLowerCase().includes(q));
  }, [students, studentSearch]);

  const qrUrl = activeQr
    ? `${window.location.origin}/join?type=attendance&classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(activeQr.token)}`
    : "";

  const presentCount = students.filter(
    (s) => attendanceMap[s.id] === "present" || attendanceMap[s.id] === "late"
  ).length;
  const lateCount = students.filter((s) => attendanceMap[s.id] === "late").length;
  const awaitingCount = Math.max(0, students.length - presentCount);

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  if (!hasSchedule) {
    return (
      <Alert className="border-amber-500/40 bg-amber-500/10">
        <AlertCircle className="h-4 w-4 text-amber-600" />
        <AlertDescription>
          Please add at least one lecture in the <strong>01 Schedule</strong> tab before taking QR attendance.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Date Navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => changeDate(-1)} aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="relative">
            <Calendar className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="pl-10 w-[165px]"
            />
          </div>
          <Button variant="outline" size="icon" onClick={() => changeDate(1)} aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSelectedDate(formatDateForInput(new Date()))}>
            Today
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{formatDateDisplay(selectedDate)}</p>
      </div>

      {/* Lecture Cards Selector */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Select Lecture Card
          </p>
          <Button variant="glow" size="sm" className="hidden md:inline-flex gap-2" onClick={() => setIsQrDialogOpen(true)}>
            <QrCode className="h-4 w-4" />
            Start QR Attendance
          </Button>
        </div>

        <div className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x pb-1 md:grid md:gap-3 md:grid-cols-2 lg:grid-cols-3 md:overflow-visible md:pb-0">
          {lecturePeriods.map((period) => {
            const sub = period.subjectId ? subjects.find((s) => s.id === period.subjectId) : undefined;
            const isSelected = selectedLecture === period.number;
            return (
              <Card
                key={period.number}
                onClick={() => setSelectedLecture(period.number)}
                className={`min-w-[180px] shrink-0 snap-start md:min-w-0 cursor-pointer transition-all active:scale-[0.98] ${
                  isSelected
                    ? "border-primary bg-primary/10 shadow-xs"
                    : "hover:border-foreground/25"
                }`}
              >
                <CardContent className="p-3.5 md:p-4 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-foreground">
                      Lecture {String(period.number).padStart(2, "0")}
                    </span>
                    {isSelected && <Badge className="text-[10px]">Active</Badge>}
                  </div>
                  <p className="font-semibold text-sm text-foreground truncate">
                    {sub ? sub.name : "General Lecture"}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono tabular-nums">
                    <Clock className="h-3 w-3" />
                    {period.startTime} – {period.endTime}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Live Attendance Roster (Read-only QR results) */}
      <Card>
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <span>
                Lecture {String(selectedLecture).padStart(2, "0")}
                {selectedSubject ? ` · ${selectedSubject.name}` : ""}
              </span>
              <Badge variant="outline" className="font-mono text-xs tabular-nums">
                {presentCount} / {students.length} Present
              </Badge>
            </CardTitle>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search student..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className="pl-9 h-9"
            />
          </div>
        </CardHeader>
        <CardContent>
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              No students enrolled yet. Enroll students via QR in the 02 Students tab first.
            </p>
          ) : (
            <>
              {/* Mobile Status Summary + Card List */}
              <div className="md:hidden mb-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-primary/30 bg-primary/10 px-2.5 py-2 text-center">
                  <p className="font-mono text-sm font-bold text-foreground tabular-nums">{presentCount - lateCount}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Present</p>
                </div>
                <div className="rounded-xl border border-border bg-muted/50 px-2.5 py-2 text-center">
                  <p className="font-mono text-sm font-bold text-foreground tabular-nums">{lateCount}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Late</p>
                </div>
                <div className="rounded-xl border border-border bg-card px-2.5 py-2 text-center">
                  <p className="font-mono text-sm font-bold text-muted-foreground tabular-nums">{awaitingCount}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Awaiting</p>
                </div>
              </div>
              <div className="md:hidden divide-y divide-border/60">
                {filteredStudents.slice(0, visibleCount).map((student) => {
                  const status = attendanceMap[student.id];
                  const isBlacklistedAbsent = blacklistedAbsentMap[student.id];
                  const displayName = getStudentDisplayName(student, duplicateNameIds);
                  return (
                    <div key={student.id} className="cv-auto flex items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sidebar text-primary font-mono text-xs font-bold">
                          {getMonogram(displayName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-sm text-foreground truncate">
                            {displayName}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {student.email || "—"}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0">
                        {isBlacklistedAbsent ? (
                          <Badge variant="destructive" className="text-[11px]">
                            Blacklisted
                          </Badge>
                        ) : status === "present" ? (
                          <Badge className="gap-1 bg-primary text-primary-foreground text-[11px]">
                            <CheckCircle2 className="h-3 w-3" /> Present
                          </Badge>
                        ) : status === "late" ? (
                          <Badge variant="secondary" className="gap-1 text-[11px]">
                            <Clock className="h-3 w-3" /> Late
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground text-[11px]">
                            Awaiting
                          </Badge>
                        )}
                      </div>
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
                      <TableHead>Email</TableHead>
                      <TableHead className="text-right">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.slice(0, visibleCount).map((student) => {
                      const status = attendanceMap[student.id];
                      const isBlacklistedAbsent = blacklistedAbsentMap[student.id];
                      return (
                        <TableRow key={student.id}>
                          <TableCell className="font-medium">
                            {getStudentDisplayName(student, duplicateNameIds)}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {student.email || "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            {isBlacklistedAbsent ? (
                              <Badge variant="destructive" className="gap-1">
                                Blacklisted · Absent (-2 pts)
                              </Badge>
                            ) : status === "present" ? (
                              <Badge className="gap-1 bg-primary text-primary-foreground">
                                <CheckCircle2 className="h-3 w-3" /> Present (QR)
                              </Badge>
                            ) : status === "late" ? (
                              <Badge variant="secondary" className="gap-1">
                                <Clock className="h-3 w-3" /> Late (QR)
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">
                                Awaiting Scan
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <LoadMoreBar
                visibleCount={Math.min(visibleCount, filteredStudents.length)}
                totalCount={filteredStudents.length}
                onShowMore={() => setVisibleCount((c) => c + 20)}
                itemLabel="students"
              />
            </>
          )}
          {scans.length > 0 && (
            <p className="text-[11px] text-muted-foreground mt-3">
              Live QR scans recorded for this lecture: {scans.length}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Dynamic 40s Single-Use Attendance QR Modal */}
      <ResponsiveDialog open={isQrDialogOpen} onOpenChange={setIsQrDialogOpen}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Attendance QR · Lecture {String(selectedLecture).padStart(2, "0")}
            </ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <div className="flex flex-col items-center space-y-4 py-2">
            <div className="rounded-2xl border border-border bg-white p-5 shadow-xs">
              {qrUrl ? (
                <QRCodeSVG value={qrUrl} size={220} level="M" />
              ) : (
                <div className="h-[220px] w-[220px] flex items-center justify-center text-xs text-muted-foreground">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Single-use · Auto-refreshes every {QR_EXPIRY_SECONDS}s</span>
                <Badge variant="outline" className="font-mono tabular-nums">
                  {secondsLeft}s
                </Badge>
              </div>
              <Progress value={(secondsLeft / QR_EXPIRY_SECONDS) * 100} className="h-1.5" />
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full gap-2 text-xs"
              onClick={() => generateFreshQr(activeQr?.token)}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Generate New QR
            </Button>
          </div>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
      {/* Mobile Floating QR Attendance FAB */}
      <Button
        type="button"
        variant="glow"
        onClick={() => setIsQrDialogOpen(true)}
        className="md:hidden fixed right-4 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 h-14 rounded-2xl px-4 gap-2 shadow-xl active:scale-95 transition-transform"
      >
        <QrCode className="h-5 w-5" />
        <span className="text-xs font-bold">Start QR</span>
      </Button>
    </div>
  );
}
