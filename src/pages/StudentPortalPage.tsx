import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { QrScannerDialog } from "@/components/QrScannerDialog";
import { useAuth } from "@/contexts/AuthContext";
import { getAllStudents, getAllClasses, getAllTasks, getAllGrades, getAttendanceByClass, Class } from "@/lib/db";
import { getExcusedAsPresent } from "@/lib/marksBudget";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Progress } from "@/components/ui/progress";
import { getMonogram } from "@/lib/utils";
import { ArrowUpRight, Camera, QrCode, Clock, BookOpen, Search } from "lucide-react";
import { JoinRequest, cancelStudentJoinRequest, subscribeToStudentJoinRequests } from "@/lib/qrEnrollment";
import { isSapId } from "@/lib/studentUtils";
import { SyncedClassMeta, subscribeToSyncedClasses } from "@/lib/taskGradeSync";

export default function StudentPortalPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [enrolledClasses, setEnrolledClasses] = useState<Class[]>([]);
  const [myRequests, setMyRequests] = useState<JoinRequest[]>([]);
  const [syncedClassMeta, setSyncedClassMeta] = useState<SyncedClassMeta[]>([]);
  const [classStatsMap, setClassStatsMap] = useState<
    Record<string, { attendanceRate: number | null; pendingTasks: number }>
  >({});
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [classSearch, setClassSearch] = useState("");

  useEffect(() => {
    if (!profile?.email) return;
    return subscribeToStudentJoinRequests(profile.email, setMyRequests);
  }, [profile]);

  useEffect(() => {
    let cancelled = false;
    async function loadStudentData() {
      if (!profile) {
        setLoading(false);
        return;
      }
      try {
        const [students, classes, tasks, grades, excusedAsPresent] = await Promise.all([
          getAllStudents(),
          getAllClasses(),
          getAllTasks(),
          getAllGrades(),
          getExcusedAsPresent(),
        ]);

        const latestReqByClass = new Map<string, JoinRequest>();
        for (const req of myRequests) {
          if (!latestReqByClass.has(req.classId)) {
            latestReqByClass.set(req.classId, req);
          }
        }
        const kickedClassIds = new Set(
          Array.from(latestReqByClass.entries())
            .filter(([, req]) => req.status === "kicked")
            .map(([id]) => id)
        );

        const matchingStudents = students.filter(
          (s) =>
            !kickedClassIds.has(s.classId) &&
            (s.email?.toLowerCase() === profile.email.toLowerCase() ||
              s.name.toLowerCase() === profile.displayName.toLowerCase())
        );

        const results: Class[] = [];
        const seenClassIds = new Set<string>();

        for (const studentRecord of matchingStudents) {
          const cls = classes.find((c) => c.id === studentRecord.classId);
          if (!cls || seenClassIds.has(cls.id) || kickedClassIds.has(cls.id)) continue;
          seenClassIds.add(cls.id);
          results.push(cls);
        }

        // Include approved joinRequests (ensures cross-device visibility even before full cloud DB sync)
        for (const req of myRequests) {
          if (
            req.status === "approved" &&
            !kickedClassIds.has(req.classId) &&
            !seenClassIds.has(req.classId)
          ) {
            seenClassIds.add(req.classId);
            results.push({
              id: req.classId,
              instituteId: "",
              name: req.className,
              createdAt: new Date(req.createdAt),
            });
          }
        }

        const statsNext: Record<string, { attendanceRate: number | null; pendingTasks: number }> = {};
        await Promise.all(
          results.map(async (cls) => {
            const studentRecord = matchingStudents.find((s) => s.classId === cls.id);
            const classTasks = tasks.filter((t) => t.classId === cls.id);
            if (!studentRecord) {
              statsNext[cls.id] = { attendanceRate: null, pendingTasks: classTasks.length };
              return;
            }
            const att = await getAttendanceByClass(cls.id);
            const myAtt = att.filter((a) => a.studentId === studentRecord.id);
            const counted = myAtt.filter((a) => excusedAsPresent || a.status !== "excused");
            const presentCount = counted.filter(
              (a) => a.status === "present" || a.status === "late" || (excusedAsPresent && a.status === "excused")
            ).length;
            const attendanceRate =
              counted.length > 0 ? Math.round((presentCount / counted.length) * 100) : null;
            const gradedTaskIds = new Set(
              grades.filter((g) => g.studentId === studentRecord.id).map((g) => g.taskId)
            );
            const pendingTasks = classTasks.filter((t) => !gradedTaskIds.has(t.id)).length;
            statsNext[cls.id] = { attendanceRate, pendingTasks };
          })
        );

        if (!cancelled) {
          setClassStatsMap(statsNext);
          setEnrolledClasses(results);
        }
      } catch (err) {
        console.error("[StudentPortal] Failed to load student data:", err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadStudentData();
    return () => {
      cancelled = true;
    };
  }, [profile, myRequests]);

  useEffect(() => {
    const ids = Array.from(
      new Set([
        ...enrolledClasses.map((c) => c.id),
        ...myRequests.filter((r) => r.status === "approved").map((r) => r.classId),
      ])
    );
    if (ids.length === 0) return;
    return subscribeToSyncedClasses(ids, setSyncedClassMeta);
  }, [myRequests, enrolledClasses.length]);

  const displayedClasses = enrolledClasses.map((cls) => {
    const synced = syncedClassMeta.find((s) => s.id === cls.id);
    return synced
      ? {
          ...cls,
          name: synced.name,
          program: synced.program ?? cls.program,
          semester: synced.semester ?? cls.semester,
          section: synced.section ?? cls.section,
          subject: synced.subject ?? cls.subject,
          teacherName: synced.teacherName ?? cls.teacherName,
        }
      : cls;
  });

  const filteredDisplayedClasses = classSearch.trim()
    ? displayedClasses.filter((cls) => {
        const q = classSearch.toLowerCase();
        return (
          cls.name.toLowerCase().includes(q) ||
          (cls.subject || "").toLowerCase().includes(q) ||
          (cls.teacherName || "").toLowerCase().includes(q)
        );
      })
    : displayedClasses;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 pb-4 border-b border-border">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-44" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-36 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="hidden md:flex flex-col gap-2 pb-4 border-b border-border">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Student Portal
          </p>
          <h1 className="text-4xl font-extrabold text-foreground tracking-tight">
            Welcome, {profile?.displayName}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {profile?.email}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <div className="space-y-4">
          {myRequests.filter((r) => r.status === "pending").length > 0 && (
            <Card className="border-primary/40">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Clock className="h-4 w-4 text-primary" />
                  Pending Class Requests
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {myRequests
                  .filter((r) => r.status === "pending")
                  .map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-foreground">{req.className}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">Pending Approval</Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                          onClick={() => void cancelStudentJoinRequest(req.id)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ))}
              </CardContent>
            </Card>
          )}
          {enrolledClasses.length === 0 ? (
            <EmptyState
              icon={QrCode}
              title="No enrolled classes yet"
              description="Tap Scan QR in the bottom bar or below to scan your teacher's live 40-second class QR code."
              action={
                <Button variant="glow" size="lg" className="w-full sm:w-auto gap-2 px-6" onClick={() => setScannerOpen(true)}>
                  <Camera className="h-4 w-4" />
                  <span>Scan Class QR</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
                </Button>
              }
            />
          ) : (
            <>
              {/* Mobile Deep Forest Hero Summary Card */}
              {(() => {
                const rates = Object.values(classStatsMap)
                  .map((s) => s.attendanceRate)
                  .filter((r): r is number => r !== null);
                const overallAtt = rates.length > 0 ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : 100;
                const totalPending = Object.values(classStatsMap).reduce((sum, s) => sum + s.pendingTasks, 0);
                return (
                  <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
                    <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-primary/15 blur-2xl" />
                    <div className="relative flex items-center gap-4">
                      <ProgressRing value={overallAtt} size={82} strokeWidth={8} label="ATT" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                            Welcome, {profile?.displayName?.split(" ")[0] || "Student"}
                          </p>
                          <p className="text-base font-extrabold tracking-tight">
                            {displayedClasses.length} Enrolled {displayedClasses.length === 1 ? "Class" : "Classes"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold font-mono tabular-nums">
                            {totalPending === 0 ? "All tasks clear" : `${totalPending} pending`}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {displayedClasses.length > 2 && (
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Filter enrolled classes..."
                    value={classSearch}
                    onChange={(e) => setClassSearch(e.target.value)}
                    className="pl-10 rounded-xl bg-card border-border"
                  />
                </div>
              )}

              <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2">
                {filteredDisplayedClasses.map((classData) => {
                  const stats = classStatsMap[classData.id];
                  const monogram = getMonogram(classData.subject || classData.name);
                  return (
                    <Card
                      key={classData.id}
                      className="hover-lift cursor-pointer transition-all hover:border-primary/40 active:scale-[0.98] flex flex-col justify-between"
                      onClick={() => navigate(`/class/${classData.id}`)}
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="h-10 w-10 rounded-xl bg-sidebar text-primary font-mono text-sm font-extrabold flex items-center justify-center shrink-0 shadow-xs">
                            {monogram}
                          </div>
                          {classData.subject && (
                            <Badge variant="secondary" className="shrink-0 text-xs">
                              {classData.subject}
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="text-base font-bold truncate">
                          {classData.name}
                        </CardTitle>
                        {classData.teacherName && !isSapId(classData.teacherName) && (
                          <p className="text-xs text-muted-foreground truncate">
                            Teacher: {classData.teacherName}
                          </p>
                        )}
                      </CardHeader>
                      <CardContent className="pt-2 space-y-2.5">
                        {stats && (stats.attendanceRate !== null || stats.pendingTasks > 0) && (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-muted-foreground">
                              <span>
                                {stats.attendanceRate !== null ? `Attendance ${stats.attendanceRate}%` : "No attendance yet"}
                              </span>
                              <span className="font-semibold text-foreground">
                                {stats.pendingTasks === 0 ? "Clear" : `${stats.pendingTasks} due`}
                              </span>
                            </div>
                            {stats.attendanceRate !== null && (
                              <Progress value={stats.attendanceRate} className="h-1.5" />
                            )}
                          </div>
                        )}
                        <p className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border/50">
                          <span>Open class workspace</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}

                <Card className="hidden sm:flex border-dashed border-border/80 bg-sage-panel/25 flex-col justify-between">
                  <CardHeader className="pb-2">
                    <div className="h-10 w-10 rounded-xl bg-sage-panel flex items-center justify-center mb-2">
                      <QrCode className="h-5 w-5 text-foreground/80" />
                    </div>
                    <CardTitle className="text-base font-bold">Enroll in a New Class</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Scan your teacher&apos;s live 40-second class QR code to send an enrollment request.
                    </p>
                    <Button
                      variant="glow"
                      className="w-full gap-2"
                      onClick={() => setScannerOpen(true)}
                    >
                      <Camera className="h-4 w-4" />
                      <span>Scan Class QR</span>
                      <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>

        <EditorialGuidePanel
          eyebrow="Student Profile"
          number={String(enrolledClasses.length).padStart(2, "0")}
          title={enrolledClasses.length === 0 ? "Ready to enroll." : "Your enrolled classes."}
          description="Scan your teacher's live 40-second QR code to join a class. Click any enrolled class to open it, mark lecture attendance, and view your marks."
          highlights={[
            "Role: Student",
            `Enrolled classes: ${enrolledClasses.length}`,
            "100-point behaviour tracking.",
          ]}
          footer="Mark Me · Student"
        />
      </div>

      <QrScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Scan Class QR"
        description="Align the QR code shown by your teacher inside the frame."
        readerId="student-qr-reader"
      />
    </div>
  );
}
