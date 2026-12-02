import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { QrScannerDialog } from "@/components/QrScannerDialog";
import { useAuth } from "@/contexts/AuthContext";
import { getAllStudents, getAllClasses, getAllTasks, getAllGrades, getAttendanceByClass, Class } from "@/lib/db";
import { getExcusedAsPresent } from "@/lib/marksBudget";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ArrowUpRight, Camera, QrCode, Clock, BookOpen } from "lucide-react";
import { JoinRequest, subscribeToStudentJoinRequests } from "@/lib/qrEnrollment";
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

  useEffect(() => {
    if (!profile?.email) return;
    return subscribeToStudentJoinRequests(profile.email, setMyRequests);
  }, [profile]);

  useEffect(() => {
    async function loadStudentData() {
      if (!profile) return;
      setLoading(true);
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

      setClassStatsMap(statsNext);
      setEnrolledClasses(results);
      setLoading(false);
    }

    loadStudentData();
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
      <div className="flex flex-col gap-2 pb-3 sm:pb-4 border-b border-border">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Student Portal
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">
            Welcome, {profile?.displayName}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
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
                      <Badge variant="secondary">Pending Approval</Badge>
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
            <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2">
              {displayedClasses.map((classData) => {
                const stats = classStatsMap[classData.id];
                return (
                  <Card
                    key={classData.id}
                    className="hover-lift cursor-pointer transition-all hover:border-primary/40 active:scale-[0.99] flex flex-col justify-between"
                    onClick={() => navigate(`/class/${classData.id}`)}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="h-9 w-9 rounded-xl bg-sage-panel flex items-center justify-center">
                          <BookOpen className="h-4 w-4 text-foreground/80" />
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
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stats.attendanceRate !== null && (
                            <Badge variant="outline" className="text-[11px] font-mono tabular-nums">
                              Att: {stats.attendanceRate}%
                            </Badge>
                          )}
                          <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                            {stats.pendingTasks === 0
                              ? "All tasks clear"
                              : `${stats.pendingTasks} pending`}
                          </Badge>
                        </div>
                      )}
                      <p className="flex items-center justify-between text-xs text-muted-foreground">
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
