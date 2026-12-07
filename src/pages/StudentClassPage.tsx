import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Heart,
  QrCode,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressRing } from "@/components/ui/progress-ring";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { QrScannerDialog } from "@/components/QrScannerDialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  Attendance,
  Class,
  Grade,
  Task,
  getAllClasses,
  getAllGrades,
  getAllStudents,
  getAllTasks,
  getAttendanceByClass,
  getBehaviourByClass,
} from "@/lib/db";
import { subscribeToDataChanges } from "@/lib/dataEvents";
import {
  ATTENDANCE_WARNING_THRESHOLD,
  BASE_BEHAVIOUR_POINTS,
  BLACKLIST_ABSENT_PENALTY,
  LATE_ATTENDANCE_PENALTY,
  calculateAttendanceRate,
  calculateStudentBehaviourPoints,
  getExcusedAsPresent,
  summarizeSubjectAttendance,
} from "@/lib/marksBudget";
import {
  AttendanceScan,
  JoinRequest,
  subscribeToStudentAttendanceScans,
  subscribeToStudentJoinRequests,
} from "@/lib/qrEnrollment";
import {
  StudentBlacklist,
  StudentNotification,
  SyncedBehaviourEntry,
  subscribeToBehaviourHistoryVisibility,
  subscribeToStudentBehaviourEntries,
  subscribeToStudentBlacklists,
  subscribeToStudentNotifications,
} from "@/lib/studentNotificationsAndBlacklist";
import {
  SyncedClassMeta,
  subscribeToClassSyncedTasks,
  subscribeToStudentClassGrades,
  subscribeToSyncedClasses,
} from "@/lib/taskGradeSync";
import { isSapId } from "@/lib/studentUtils";

export default function StudentClassPage() {
  const { classId } = useParams<{ classId: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [classData, setClassData] = useState<Class | null>(null);
  const [attendanceRate, setAttendanceRate] = useState(100);
  const [behaviourPoints, setBehaviourPoints] = useState(BASE_BEHAVIOUR_POINTS);
  const [gradedCount, setGradedCount] = useState(0);
  const [totalTasksCount, setTotalTasksCount] = useState(0);
  const [taskItems, setTaskItems] = useState<Array<{ task: Task; grade?: Grade }>>([]);
  const [syncedTasks, setSyncedTasks] = useState<Task[]>([]);
  const [syncedGrades, setSyncedGrades] = useState<Grade[]>([]);
  const [selectedTaskItem, setSelectedTaskItem] = useState<{ task: Task; grade?: Grade } | null>(null);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [liveScans, setLiveScans] = useState<AttendanceScan[]>([]);
  const [activeBans, setActiveBans] = useState<StudentBlacklist[]>([]);
  const [classNotifs, setClassNotifs] = useState<StudentNotification[]>([]);
  const [syncedBeh, setSyncedBeh] = useState<SyncedBehaviourEntry[]>([]);
  const [syncedClassMeta, setSyncedClassMeta] = useState<SyncedClassMeta | null>(null);
  const [showBehaviourHistory, setShowBehaviourHistory] = useState(true);
  const [approvedReq, setApprovedReq] = useState<JoinRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!profile?.email || !classId) return;
    const unsubReqs = subscribeToStudentJoinRequests(profile.email, (reqs) => {
      const latestForClass = reqs.find((r) => r.classId === classId);
      if (latestForClass?.status === "kicked") {
        setApprovedReq(null);
        navigate("/student", { replace: true });
        return;
      }
      const match = reqs.find((r) => r.classId === classId && r.status === "approved") ?? null;
      setApprovedReq(match);
    });
    const unsubScans = subscribeToStudentAttendanceScans(classId, profile.email, setLiveScans);
    const unsubBans = subscribeToStudentBlacklists(profile.email, (bans) => {
      setActiveBans(
        bans.filter(
          (b) => b.classId === classId && b.active && b.consumedLectureKeys.length < b.totalLectures
        )
      );
    });
    const unsubNotifs = subscribeToStudentNotifications(profile.email, [classId], (notifs) => {
      setClassNotifs(notifs.filter((n) => n.classId === classId).slice(0, 6));
    });
    const unsubTasks = subscribeToClassSyncedTasks(classId, setSyncedTasks);
    const unsubGrades = subscribeToStudentClassGrades(classId, profile.email, setSyncedGrades);
    const unsubBeh = subscribeToStudentBehaviourEntries(classId, profile.email, setSyncedBeh);
    const unsubBehVis = subscribeToBehaviourHistoryVisibility(classId, setShowBehaviourHistory);
    const unsubClass = subscribeToSyncedClasses([classId], (items) => {
      setSyncedClassMeta(items[0] ?? null);
    });
    return () => {
      unsubReqs();
      unsubScans();
      unsubBans();
      unsubNotifs();
      unsubTasks();
      unsubGrades();
      unsubBeh();
      unsubBehVis();
      unsubClass();
    };
  }, [profile?.email, classId]);

  useEffect(() => {
    async function load() {
      if (!profile || !classId) return;
      setLoading(true);
      const [classes, students, tasks, grades] = await Promise.all([
        getAllClasses(),
        getAllStudents(),
        getAllTasks(),
        getAllGrades(),
      ]);

      const cls = classes.find((c) => c.id === classId) ?? null;
      const mergedTasksMap = new Map<string, Task>();
      tasks.filter((t) => t.classId === classId).forEach((t) => mergedTasksMap.set(t.id, t));
      syncedTasks.forEach((t) => mergedTasksMap.set(t.id, t));
      const classTasks = Array.from(mergedTasksMap.values());

      if (!cls && approvedReq) {
        setClassData({
          id: approvedReq.classId,
          instituteId: "",
          name: approvedReq.className,
          createdAt: new Date(approvedReq.createdAt),
        });
        setRecords([]);
        setAttendanceRate(100);
        setBehaviourPoints(BASE_BEHAVIOUR_POINTS);
        const gradeByTask = new Map<string, Grade>();
        syncedGrades.forEach((g) => gradeByTask.set(g.taskId, g));
        setTotalTasksCount(classTasks.length);
        setGradedCount(classTasks.filter((t) => gradeByTask.has(t.id)).length);
        setTaskItems(
          classTasks
            .map((task) => ({ task, grade: gradeByTask.get(task.id) }))
            .sort((a, b) => new Date(b.task.createdAt).getTime() - new Date(a.task.createdAt).getTime())
        );
        setLoading(false);
        return;
      }

      setClassData(cls);
      if (!cls) {
        setLoading(false);
        return;
      }

      const studentRecord = students.find(
        (s) =>
          s.classId === cls.id &&
          (s.email?.toLowerCase() === profile.email.toLowerCase() ||
            s.name.toLowerCase() === profile.displayName.toLowerCase())
      );

      setTotalTasksCount(classTasks.length);

      const gradeByTask = new Map<string, Grade>();
      if (studentRecord) {
        const [att, beh] = await Promise.all([
          getAttendanceByClass(cls.id),
          getBehaviourByClass(cls.id),
        ]);
        const excusedAsPresent = await getExcusedAsPresent();
        const myAtt = att
          .filter((a) => a.studentId === studentRecord.id)
          .sort((a, b) => b.date.localeCompare(a.date) || (b.lectureNumber ?? 1) - (a.lectureNumber ?? 1));
        const myBeh = beh.filter((b) => b.studentId === studentRecord.id);
        grades
          .filter((g: Grade) => g.studentId === studentRecord.id)
          .forEach((g) => gradeByTask.set(g.taskId, g));

        setRecords(myAtt);
        setAttendanceRate(myAtt.length > 0 ? Math.round(calculateAttendanceRate(myAtt, excusedAsPresent) * 100) : 100);
        setBehaviourPoints(calculateStudentBehaviourPoints(myBeh, myAtt));
      }
      syncedGrades.forEach((g) => gradeByTask.set(g.taskId, g));
      setGradedCount(classTasks.filter((t) => gradeByTask.has(t.id)).length);
      setTaskItems(
        classTasks
          .map((task) => ({ task, grade: gradeByTask.get(task.id) }))
          .sort((a, b) => new Date(b.task.createdAt).getTime() - new Date(a.task.createdAt).getTime())
      );
      setLoading(false);
    }

    load();
    const unsubEvents = subscribeToDataChanges((event) => {
      if (
        event.type === "grade" ||
        event.type === "task" ||
        event.type === "attendance" ||
        event.type === "behaviour"
      ) {
        void load();
      }
    });
    return unsubEvents;
  }, [profile, classId, approvedReq, syncedTasks, syncedGrades]);

  const mergedHistory = (() => {
    const subjectsById = new Map((classData?.subjects ?? []).map((s) => [s.id, s.name]));
    const periodsByNum = new Map((classData?.lecturePeriods ?? []).map((p) => [p.number, p]));

    const byKey = new Map<
      string,
      {
        id: string;
        date: string;
        lectureNumber: number;
        subjectName?: string;
        lectureTime?: string;
        scannedAt?: number;
        createdAtMs?: number;
        status: Attendance["status"];
      }
    >();

    for (const rec of records) {
      const lec = rec.lectureNumber ?? 1;
      const period = periodsByNum.get(lec);
      const subjectName =
        (rec.subjectId ? subjectsById.get(rec.subjectId) : undefined) ??
        (period?.subjectId ? subjectsById.get(period.subjectId) : undefined) ??
        classData?.subject;
      const lectureTime = period ? `${period.startTime} - ${period.endTime}` : undefined;

      byKey.set(`${rec.date}_${lec}`, {
        id: rec.id,
        date: rec.date,
        lectureNumber: lec,
        subjectName,
        lectureTime,
        createdAtMs: new Date(rec.createdAt).getTime(),
        status: rec.status,
      });
    }

    for (const scan of liveScans) {
      const key = `${scan.date}_${scan.lectureNumber}`;
      const period = periodsByNum.get(scan.lectureNumber);
      const resolvedSubject =
        scan.subjectName ??
        (scan.subjectId ? subjectsById.get(scan.subjectId) : undefined) ??
        (period?.subjectId ? subjectsById.get(period.subjectId) : undefined) ??
        classData?.subject;
      const resolvedTime =
        scan.lectureTime ?? (period ? `${period.startTime} - ${period.endTime}` : undefined);

      const existing = byKey.get(key);
      if (existing) {
        byKey.set(key, {
          ...existing,
          subjectName: existing.subjectName ?? resolvedSubject,
          lectureTime: existing.lectureTime ?? resolvedTime,
          scannedAt: scan.createdAt,
        });
      } else {
        byKey.set(key, {
          id: scan.id,
          date: scan.date,
          lectureNumber: scan.lectureNumber,
          subjectName: resolvedSubject,
          lectureTime: resolvedTime,
          scannedAt: scan.createdAt,
          status: scan.status ?? "present",
        });
      }
    }

    return Array.from(byKey.values()).sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        (b.scannedAt ?? b.createdAtMs ?? 0) - (a.scannedAt ?? a.createdAtMs ?? 0) ||
        b.lectureNumber - a.lectureNumber
    );
  })();

  const subjectStats = summarizeSubjectAttendance(mergedHistory, getExcusedAsPresent());
  const lowAttendanceSubjects = subjectStats.filter((s) => s.belowThreshold);

  const behaviourLog = [
    ...syncedBeh.map((b) => ({
      id: b.id,
      date: b.date,
      lectureNumber: b.lectureNumber,
      subjectName: b.subjectName,
      label: b.rating.replace("_", " "),
      delta: b.delta,
      note: b.comments,
      timestamp: b.updatedAt,
    })),
    ...mergedHistory
      .filter((r) => r.status === "late")
      .map((r) => ({
        id: `late_${r.id}`,
        date: r.date,
        lectureNumber: r.lectureNumber,
        subjectName: r.subjectName,
        label: "Late attendance",
        delta: -LATE_ATTENDANCE_PENALTY,
        note: undefined,
        timestamp: r.scannedAt ?? r.createdAtMs ?? 0,
      })),
    ...records
      .filter((r) => r.status === "absent" && r.blacklistedAbsent)
      .map((r) => ({
        id: `bl_${r.id}`,
        date: r.date,
        lectureNumber: r.lectureNumber ?? 1,
        subjectName: r.subjectName,
        label: "Blacklisted absence",
        delta: -BLACKLIST_ABSENT_PENALTY,
        note: r.notes,
        timestamp: new Date(r.createdAt).getTime(),
      })),
  ].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.timestamp - a.timestamp ||
      b.lectureNumber - a.lectureNumber
  );

  const gradedScoresPct = taskItems
    .filter((i) => i.grade && i.task.maxScore > 0)
    .map((i) => (i.grade!.score / i.task.maxScore) * 100);
  const avgGradePct =
    gradedScoresPct.length > 0
      ? Math.round(gradedScoresPct.reduce((a, b) => a + b, 0) / gradedScoresPct.length)
      : null;

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="space-y-2 pb-3 border-b border-border">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    );
  }

  if (!classData) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" className="gap-2" onClick={() => navigate("/")}>
          <ArrowLeft className="h-4 w-4" />
          Back to Classes
        </Button>
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Class not found or you are not enrolled yet.
          </CardContent>
        </Card>
      </div>
    );
  }

  const subjectStatsCard =
    subjectStats.length > 0 ? (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base">
            <span className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              Subject-wise Attendance
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              Min {ATTENDANCE_WARNING_THRESHOLD}%
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {subjectStats.map((sub) => (
            <div key={sub.subjectName} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">{sub.subjectName}</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {sub.present}/{sub.total} ({sub.rate}%)
                  </span>
                  {sub.belowThreshold && (
                    <Badge variant="destructive" className="text-[10px]">
                      Attend {sub.classesNeeded} more
                    </Badge>
                  )}
                </div>
              </div>
              <Progress value={sub.rate} className="h-1.5" />
            </div>
          ))}
        </CardContent>
      </Card>
    ) : null;

  const attendanceHistoryCard = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-primary" />
            Attendance History
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {mergedHistory.length} record{mergedHistory.length === 1 ? "" : "s"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {mergedHistory.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">No attendance records yet</p>
            <p className="text-xs text-muted-foreground">
              Use Scan QR when your teacher displays the live lecture QR code.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {mergedHistory.map((rec) => {
              const formattedDate = new Date(`${rec.date}T00:00:00`).toLocaleDateString(undefined, {
                weekday: "short",
                month: "short",
                day: "numeric",
                year: "numeric",
              });
              const scannedTime = rec.scannedAt
                ? new Date(rec.scannedAt).toLocaleTimeString(undefined, {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : null;
              return (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">
                        Lecture {String(rec.lectureNumber).padStart(2, "0")}
                      </span>
                      {rec.subjectName && (
                        <Badge variant="secondary" className="text-[11px] font-medium">
                          {rec.subjectName}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formattedDate}
                      {rec.lectureTime ? ` · ${rec.lectureTime}` : ""}
                      {scannedTime ? ` · ${scannedTime}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant={rec.status === "present" ? "default" : "secondary"}
                    className="gap-1 capitalize shrink-0"
                  >
                    {rec.status === "present" && <CheckCircle2 className="h-3 w-3" />}
                    {rec.status}
                  </Badge>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );

  const tasksListCard = (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-primary" />
            Tasks &amp; Marks
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {gradedCount} / {totalTasksCount} graded
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {taskItems.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No tasks assigned in this class yet.
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {taskItems.map(({ task, grade }) => {
              const typeLabel =
                task.customTypeLabel ||
                task.type.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
              const pct =
                grade && task.maxScore > 0 ? Math.round((grade.score / task.maxScore) * 100) : null;
              return (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => setSelectedTaskItem({ task, grade })}
                  className="w-full text-left flex items-center justify-between gap-3 py-3 px-2 -mx-2 rounded-xl hover:bg-muted/50 active:bg-muted/70 transition-colors"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-foreground truncate">
                        {task.title}
                      </span>
                      <Badge variant="secondary" className="text-[11px]">
                        {typeLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {task.dueDate ? `Due ${new Date(task.dueDate).toLocaleDateString()}` : "No due date"}
                      {" · "}Max {task.maxScore}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {grade ? (
                      <Badge className="font-mono tabular-nums">
                        {grade.score}/{task.maxScore} ({pct}%)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">
                        Pending
                      </Badge>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );

  const behaviourHistoryCard = showBehaviourHistory ? (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Heart className="h-4 w-4 text-primary" />
            Behaviour History Log
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            {behaviourLog.length} entr{behaviourLog.length === 1 ? "y" : "ies"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {behaviourLog.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            No behaviour entries recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {behaviourLog.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold capitalize text-foreground">{item.label}</span>
                    {item.subjectName && (
                      <Badge variant="secondary" className="text-[11px]">
                        {item.subjectName}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Lecture {String(item.lectureNumber).padStart(2, "0")} · {item.date}
                  </p>
                  {item.note && <p className="text-xs text-foreground/80 pt-0.5">{item.note}</p>}
                </div>
                <Badge
                  variant={item.delta < 0 ? "destructive" : item.delta > 0 ? "default" : "secondary"}
                  className="font-mono shrink-0"
                >
                  {item.delta > 0 ? `+${item.delta}` : item.delta} pts
                </Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  ) : null;

  const noticesCard =
    classNotifs.length > 0 ? (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-primary" />
            Tasks &amp; Teacher Notices
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-border/60">
          {classNotifs.map((n) => (
            <div key={n.id} className="flex items-start gap-3 py-3 text-sm">
              {n.kind === "blacklist" ? (
                <Ban className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              ) : n.kind === "warning" ? (
                <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <ClipboardList className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold text-foreground">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.message}</p>
                <p className="text-[11px] text-muted-foreground/80">
                  {n.dueDate ? `Due ${n.dueDate} · ` : ""}
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    ) : null;

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="hidden md:flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-4 border-b border-border">
        <div className="space-y-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="hidden md:inline-flex gap-1.5 -ml-2 text-muted-foreground hover:text-foreground"
            onClick={() => navigate("/")}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Classes
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">
              {syncedClassMeta?.name ?? classData.name}
            </h1>
            {(syncedClassMeta?.subject ?? classData.subject) && (
              <Badge variant="secondary" className="text-xs">
                {syncedClassMeta?.subject ?? classData.subject}
              </Badge>
            )}
          </div>
          {(() => {
            const teacherName = syncedClassMeta?.teacherName ?? classData.teacherName;
            return teacherName && !isSapId(teacherName) ? (
              <p className="text-xs sm:text-sm text-muted-foreground">
                Teacher: {teacherName}
              </p>
            ) : null;
          })()}
        </div>

        <Button
          variant="glow"
          className="hidden md:inline-flex gap-2 px-5"
          onClick={() => setScannerOpen(true)}
        >
          <Camera className="h-4 w-4" />
          <span>Mark Attendance (Scan QR)</span>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <div className="space-y-6 min-w-0">
          {activeBans.length > 0 && (
            <div className="space-y-2">
              {activeBans.map((ban) => (
                <div
                  key={ban.id}
                  className="flex items-start gap-3 rounded-2xl border border-destructive/50 bg-destructive/10 p-4 text-sm"
                >
                  <Ban className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-destructive">
                      Blacklisted from {ban.subjectName} ({ban.consumedLectureKeys.length}/{ban.totalLectures} lectures)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      QR attendance is blocked for this subject and marked Absent (-2 behaviour pts/lecture) until lifted by your teacher.
                      {ban.reason ? ` Reason: ${ban.reason}` : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Mobile Deep Forest Hero Summary Card */}
          <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
            <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-primary/15 blur-2xl" />
            <div className="relative mb-3 pb-3 border-b border-sidebar-border/80 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h1 className="font-display text-lg font-extrabold tracking-tight truncate">
                  {syncedClassMeta?.name ?? classData.name}
                </h1>
                {(() => {
                  const teacherName = syncedClassMeta?.teacherName ?? classData.teacherName;
                  return teacherName && !isSapId(teacherName) ? (
                    <p className="text-[11px] text-sidebar-foreground/70 truncate">
                      Teacher: {teacherName}
                    </p>
                  ) : null;
                })()}
              </div>
              {(syncedClassMeta?.subject ?? classData.subject) && (
                <span className="shrink-0 rounded-full bg-primary/20 border border-primary/30 px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                  {syncedClassMeta?.subject ?? classData.subject}
                </span>
              )}
            </div>
            <div className="relative flex items-center gap-4">
              <ProgressRing value={attendanceRate} size={88} strokeWidth={8} label="ATT" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-white/10 px-2.5 py-1.5">
                    <p className="text-[10px] uppercase tracking-wider text-white/65">Behaviour</p>
                    <p className="font-mono text-sm font-bold text-primary tabular-nums">
                      {behaviourPoints}/{BASE_BEHAVIOUR_POINTS}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/10 px-2.5 py-1.5">
                    <p className="text-[10px] uppercase tracking-wider text-white/65">Avg Grade</p>
                    <p className="font-mono text-sm font-bold text-white tabular-nums">
                      {avgGradePct !== null ? `${avgGradePct}%` : "—"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-white/75 font-mono tabular-nums px-0.5">
                  <span>Tasks Graded</span>
                  <span className="font-bold text-white">{gradedCount}/{totalTasksCount}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Desktop 4-col KPI Grid */}
          <div className="hidden md:grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" /> Attendance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="font-mono text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                  {attendanceRate}%
                </p>
                <Progress value={attendanceRate} className="h-1.5" />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Heart className="h-3.5 w-3.5" /> Behaviour
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                  {behaviourPoints}{" "}
                  <span className="text-xs sm:text-sm font-normal text-muted-foreground">
                    / {BASE_BEHAVIOUR_POINTS}
                  </span>
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ClipboardList className="h-3.5 w-3.5" /> Tasks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                  {gradedCount}{" "}
                  <span className="text-xs sm:text-sm font-normal text-muted-foreground">
                    / {totalTasksCount}
                  </span>
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1.5">
                <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Avg Grade
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-mono text-xl sm:text-2xl font-bold text-foreground tabular-nums">
                  {avgGradePct !== null ? `${avgGradePct}%` : "—"}
                </p>
              </CardContent>
            </Card>
          </div>

          {lowAttendanceSubjects.length > 0 && (
            <div className="flex items-start gap-3 rounded-2xl border border-destructive/50 bg-destructive/10 p-3.5 sm:p-4 text-sm">
              <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-destructive">
                  Low Attendance Alert (&lt;{ATTENDANCE_WARNING_THRESHOLD}%)
                </p>
                <p className="text-xs text-muted-foreground">
                  {lowAttendanceSubjects
                    .map((s) => `${s.subjectName} (${s.rate}% — attend ${s.classesNeeded} more)`)
                    .join(" · ")}
                </p>
              </div>
            </div>
          )}

          {/* Mobile Segmented Tabs */}
          <div className="md:hidden">
            <Tabs defaultValue="tasks" className="w-full space-y-3">
              <TabsList
                className="sticky top-[56px] z-20 grid w-full h-auto p-1 rounded-xl bg-muted/90 backdrop-blur-md shadow-xs"
                style={{ gridTemplateColumns: `repeat(${showBehaviourHistory ? 3 : 2}, minmax(0, 1fr))` }}
              >
                <TabsTrigger value="tasks" className="rounded-lg text-xs">
                  Tasks
                </TabsTrigger>
                <TabsTrigger value="attendance" className="rounded-lg text-xs">
                  Attendance
                </TabsTrigger>
                {showBehaviourHistory && (
                  <TabsTrigger value="behaviour" className="rounded-lg text-xs">
                    Behaviour
                  </TabsTrigger>
                )}
              </TabsList>
              <TabsContent value="tasks" className="mt-0 space-y-4">
                {tasksListCard}
                {noticesCard}
              </TabsContent>
              <TabsContent value="attendance" className="mt-0 space-y-4">
                {subjectStatsCard}
                {attendanceHistoryCard}
              </TabsContent>
              {showBehaviourHistory && (
                <TabsContent value="behaviour" className="mt-0">
                  {behaviourHistoryCard}
                </TabsContent>
              )}
            </Tabs>
          </div>

          {/* Desktop Stacked Layout */}
          <div className="hidden md:block space-y-6">
            {subjectStatsCard}
            {attendanceHistoryCard}
            {tasksListCard}
            {behaviourHistoryCard}
            {noticesCard}
          </div>
        </div>

        <EditorialGuidePanel
          eyebrow="Student Class"
          number="01"
          title="Mark lecture attendance."
          description="Open this class during your lecture and scan the teacher's live 40-second attendance QR code. Each QR code expires immediately after one scan."
          highlights={[
            `Attendance: ${attendanceRate}%`,
            `Behaviour: ${behaviourPoints} / ${BASE_BEHAVIOUR_POINTS}`,
            `Tasks graded: ${gradedCount} / ${totalTasksCount}`,
          ]}
          footer="Mark Me · Student"
        />
      </div>

      <ResponsiveDialog open={!!selectedTaskItem} onOpenChange={(open) => !open && setSelectedTaskItem(null)}>
        <ResponsiveDialogContent className="sm:max-w-md">
          {selectedTaskItem && (
            <>
              <ResponsiveDialogHeader>
                <ResponsiveDialogTitle className="flex flex-wrap items-center gap-2 pr-6">
                  <span>{selectedTaskItem.task.title}</span>
                  <Badge variant="secondary" className="text-xs">
                    {selectedTaskItem.task.customTypeLabel ||
                      selectedTaskItem.task.type
                        .replace("_", " ")
                        .replace(/\b\w/g, (c) => c.toUpperCase())}
                  </Badge>
                </ResponsiveDialogTitle>
                <ResponsiveDialogDescription className="text-xs">
                  {selectedTaskItem.task.dueDate
                    ? `Due ${new Date(selectedTaskItem.task.dueDate).toLocaleDateString()}`
                    : "No due date"}
                  {" · "}Max Score: {selectedTaskItem.task.maxScore}
                </ResponsiveDialogDescription>
              </ResponsiveDialogHeader>

              <div className="space-y-4">
                <div className="rounded-xl border border-border p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground font-medium">Your Marks</span>
                    {selectedTaskItem.grade ? (
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {selectedTaskItem.grade.score} / {selectedTaskItem.task.maxScore} (
                        {selectedTaskItem.task.maxScore > 0
                          ? Math.round(
                              (selectedTaskItem.grade.score / selectedTaskItem.task.maxScore) * 100
                            )
                          : 0}
                        %)
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Not graded yet</span>
                    )}
                  </div>
                  {selectedTaskItem.grade && selectedTaskItem.task.maxScore > 0 && (
                    <Progress
                      value={
                        (selectedTaskItem.grade.score / selectedTaskItem.task.maxScore) * 100
                      }
                      className="h-2"
                    />
                  )}
                </div>

                {selectedTaskItem.task.description && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Task Details</p>
                    <p className="text-sm text-foreground whitespace-pre-wrap rounded-xl bg-muted/40 p-3">
                      {selectedTaskItem.task.description}
                    </p>
                  </div>
                )}

                {selectedTaskItem.grade?.feedback && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">Teacher Feedback</p>
                    <p className="text-sm text-foreground rounded-xl bg-sage-panel/60 p-3">
                      {selectedTaskItem.grade.feedback}
                    </p>
                  </div>
                )}

                {selectedTaskItem.grade?.gradedAt && (
                  <p className="text-[11px] text-muted-foreground">
                    Graded on {new Date(selectedTaskItem.grade.gradedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </>
          )}
        </ResponsiveDialogContent>
      </ResponsiveDialog>

      <QrScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Scan Attendance QR"
        description="Point your camera at the 40-second attendance QR code displayed by your teacher."
        readerId="student-class-qr-reader"
      />
    </div>
  );
}
