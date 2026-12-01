import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { useAuth } from "@/contexts/AuthContext";
import {
  getAllStudents,
  getAllClasses,
  getAllTasks,
  getAllGrades,
  getAttendanceByClass,
  getBehaviourByClass,
  Class,
  Task,
  Grade,
  Attendance,
  Behaviour,
} from "@/lib/db";
import {
  BASE_BEHAVIOUR_POINTS,
  calculateAttendanceRate,
  calculateStudentBehaviourPoints,
  getExcusedAsPresent,
} from "@/lib/marksBudget";
import { Calendar, Heart, ClipboardList, ArrowUpRight, Camera, QrCode, RefreshCw, AlertCircle, Clock } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { toast } from "sonner";
import { JoinRequest, subscribeToStudentJoinRequests } from "@/lib/qrEnrollment";

interface EnrolledClassSummary {
  classData: Class;
  attendanceRate: number;
  behaviourPoints: number;
  gradedCount: number;
  totalTasksCount: number;
}

const QR_READER_ID = "student-qr-reader";

export default function StudentPortalPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [summaries, setSummaries] = useState<EnrolledClassSummary[]>([]);
  const [myRequests, setMyRequests] = useState<JoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState<"join" | "attendance">("join");
  const [selectedClass, setSelectedClass] = useState<EnrolledClassSummary | null>(null);
  const [scannerAttempt, setScannerAttempt] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const navigateFromJoinUrl = useCallback(
    (rawUrl: string): boolean => {
      try {
        const url = new URL(rawUrl.trim(), window.location.origin);
        const classId = url.searchParams.get("classId");
        const token = url.searchParams.get("token");
        const type = url.searchParams.get("type");
        if (!classId || !token) return false;
        const typeParam = type ? `&type=${encodeURIComponent(type)}` : "";
        navigate(`/join?classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(token)}${typeParam}`);
        return true;
      } catch {
        return false;
      }
    },
    [navigate]
  );

  useEffect(() => {
    const stopSafely = async (scanner: Html5Qrcode | null) => {
      if (!scanner) return;
      try {
        if (scanner.isScanning) {
          await scanner.stop();
        }
      } catch {
        // Ignore html5-qrcode transition errors
      }
    };

    if (!scannerOpen) {
      setCameraError(null);
      return;
    }

    let cancelled = false;
    let activeScanner: Html5Qrcode | null = null;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      setCameraError(null);
      try {
        const scanner = new Html5Qrcode(QR_READER_ID);
        activeScanner = scanner;
        scannerRef.current = scanner;
        const onDecoded = (decodedText: string) => {
          if (navigateFromJoinUrl(decodedText)) {
            setScannerOpen(false);
          } else {
            toast.error("Invalid Mark Me QR code");
          }
        };
        const scanConfig = { fps: 10, qrbox: { width: 210, height: 210 } };

        try {
          await scanner.start({ facingMode: "environment" }, scanConfig, onDecoded, () => {});
        } catch {
          // Fallback to first available camera (common on laptop webcams)
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error("No camera found on this device.");
          }
          await scanner.start(cameras[0].id, scanConfig, onDecoded, () => {});
        }
        if (cancelled) {
          await stopSafely(scanner);
        }
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? err.message
              : "Camera access denied or unavailable."
          );
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      const scanner = activeScanner || scannerRef.current;
      scannerRef.current = null;
      void stopSafely(scanner);
    };
  }, [scannerOpen, scannerAttempt, navigateFromJoinUrl]);

  useEffect(() => {
    if (!profile?.email) return;
    const unsubReqs = subscribeToStudentJoinRequests(profile.email, setMyRequests);
    return unsubReqs;
  }, [profile]);

  useEffect(() => {
    async function loadStudentData() {
      if (!profile) return;
      const [students, classes, tasks, grades] = await Promise.all([
        getAllStudents(),
        getAllClasses(),
        getAllTasks(),
        getAllGrades(),
      ]);

      const myRecords = students.filter(
        (s) => s.email?.trim().toLowerCase() === profile.email.toLowerCase()
      );
      const excusedAsPresent = getExcusedAsPresent();

      const results: EnrolledClassSummary[] = [];
      const seenClassIds = new Set<string>();

      for (const studentRecord of myRecords) {
        const cls = classes.find((c) => c.id === studentRecord.classId);
        if (!cls) continue;
        seenClassIds.add(cls.id);
        const [att, beh]: [Attendance[], Behaviour[]] = await Promise.all([
          getAttendanceByClass(cls.id),
          getBehaviourByClass(cls.id),
        ]);
        const myAtt = att.filter((a) => a.studentId === studentRecord.id);
        const myBeh = beh.filter((b) => b.studentId === studentRecord.id);
        const classTasks = tasks.filter((t) => t.classId === cls.id);
        const myGrades = grades.filter((g: Grade) => g.studentId === studentRecord.id);

        results.push({
          classData: cls,
          attendanceRate: myAtt.length > 0 ? Math.round(calculateAttendanceRate(myAtt, excusedAsPresent) * 100) : 100,
          behaviourPoints: calculateStudentBehaviourPoints(myBeh, myAtt),
          gradedCount: classTasks.filter((t) => myGrades.some((g) => g.taskId === t.id)).length,
          totalTasksCount: classTasks.length,
        });
      }

      // Include approved joinRequests (ensures cross-device visibility even before full cloud DB sync)
      for (const req of myRequests) {
        if (req.status === "approved" && !seenClassIds.has(req.classId)) {
          seenClassIds.add(req.classId);
          results.push({
            classData: {
              id: req.classId,
              instituteId: "",
              name: req.className,
              createdAt: new Date(req.createdAt),
            },
            attendanceRate: 100,
            behaviourPoints: BASE_BEHAVIOUR_POINTS,
            gradedCount: 0,
            totalTasksCount: 0,
          });
        }
      }

      setSummaries(results);
      setLoading(false);
    }

    loadStudentData();
  }, [profile, myRequests]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-4 border-b border-border">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Student Portal
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
            Welcome, {profile?.displayName}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{profile?.email}</p>
        </div>
        {summaries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="gap-2 px-4"
              onClick={() => {
                setScannerMode("attendance");
                setScannerOpen(true);
              }}
            >
              <QrCode className="h-4 w-4" />
              <span>Mark Attendance</span>
            </Button>
            <Button
              variant="glow"
              className="gap-2 px-5"
              onClick={() => {
                setScannerMode("join");
                setScannerOpen(true);
              }}
            >
              <Camera className="h-4 w-4" />
              <span>Join Class</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Button>
          </div>
        )}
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
          {summaries.length === 0 ? (
            <Card className="min-h-[400px] flex items-center justify-center relative overflow-hidden">
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[220px] w-[220px] rounded-full border border-border/50" />
                <div className="absolute h-[360px] w-[360px] rounded-full border border-border/35" />
              </div>
              <CardContent className="relative z-10 flex flex-col items-center justify-center py-14 px-6 text-center max-w-md">
                <div className="h-14 w-14 rounded-2xl bg-sage-panel flex items-center justify-center mb-5">
                  <QrCode className="h-6 w-6 text-foreground/80" />
                </div>
                <h2 className="text-xl font-bold text-foreground tracking-tight">
                  Join your first class.
                </h2>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  Point your camera at the 40-second QR code displayed by your teacher to send a class joining request.
                </p>
                <Button
                  variant="glow"
                  className="gap-2 px-6 mt-6"
                  onClick={() => {
                    setScannerMode("join");
                    setScannerOpen(true);
                  }}
                >
                  <Camera className="h-4 w-4" />
                  <span>Scan Class QR</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {summaries.map((summary) => {
                const { classData, attendanceRate, behaviourPoints, gradedCount, totalTasksCount } = summary;
                return (
                <Card
                  key={classData.id}
                  className="hover-lift cursor-pointer transition-colors hover:border-primary/40"
                  onClick={() => setSelectedClass(summary)}
                >
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center justify-between gap-2 text-base">
                      <span className="truncate font-bold">{classData.name}</span>
                      {classData.subject && (
                        <Badge variant="secondary" className="shrink-0 text-xs">
                          {classData.subject}
                        </Badge>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Calendar className="h-3.5 w-3.5" /> Attendance
                        </span>
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          {attendanceRate}%
                        </span>
                      </div>
                      <Progress value={attendanceRate} className="h-1.5" />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60">
                      <div className="rounded-xl bg-sage-panel/60 p-2.5">
                        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <Heart className="h-3 w-3" /> Behaviour
                        </p>
                        <p className="font-mono text-sm font-bold text-foreground mt-0.5 tabular-nums">
                          {behaviourPoints} / {BASE_BEHAVIOUR_POINTS}
                        </p>
                      </div>
                      <div className="rounded-xl bg-sage-panel/60 p-2.5">
                        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                          <ClipboardList className="h-3 w-3" /> Tasks Graded
                        </p>
                        <p className="font-mono text-sm font-bold text-foreground mt-0.5 tabular-nums">
                          {gradedCount} / {totalTasksCount}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full gap-2 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        setScannerMode("attendance");
                        setScannerOpen(true);
                      }}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Mark Attendance (Scan QR)
                    </Button>
                  </CardContent>
                </Card>
                );
              })}
            </div>
          )}
        </div>

        <EditorialGuidePanel
          eyebrow="Student Profile"
          number={String(summaries.length).padStart(2, "0")}
          title={summaries.length === 0 ? "Ready to enroll." : "Your academic overview."}
          description="Scan your teacher's live 40-second QR code to join a class. Once approved, attendance, behaviour points, and graded tasks appear here."
          highlights={[
            "Role: Student",
            `Enrolled classes: ${summaries.length}`,
            "100-point behaviour tracking.",
          ]}
          footer="Mark Me · Student"
        />
      </div>

      {/* Enrolled Class Detail Dialog */}
      <Dialog open={!!selectedClass} onOpenChange={(open) => !open && setSelectedClass(null)}>
        <DialogContent className="sm:max-w-md">
          {selectedClass && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                  <span className="truncate">{selectedClass.classData.name}</span>
                  {selectedClass.classData.subject && (
                    <Badge variant="secondary" className="shrink-0 text-xs">
                      {selectedClass.classData.subject}
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Scan your teacher&apos;s live 40-second attendance QR code during lecture to mark yourself present.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="space-y-1.5 rounded-xl border border-border p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Calendar className="h-3.5 w-3.5" /> Overall Attendance
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {selectedClass.attendanceRate}%
                    </span>
                  </div>
                  <Progress value={selectedClass.attendanceRate} className="h-2" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-sage-panel/60 p-3">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Heart className="h-3.5 w-3.5" /> Behaviour
                    </p>
                    <p className="font-mono text-base font-bold text-foreground mt-1 tabular-nums">
                      {selectedClass.behaviourPoints} / {BASE_BEHAVIOUR_POINTS}
                    </p>
                  </div>
                  <div className="rounded-xl bg-sage-panel/60 p-3">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <ClipboardList className="h-3.5 w-3.5" /> Tasks Graded
                    </p>
                    <p className="font-mono text-base font-bold text-foreground mt-1 tabular-nums">
                      {selectedClass.gradedCount} / {selectedClass.totalTasksCount}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="glow"
                  className="w-full gap-2"
                  onClick={() => {
                    setSelectedClass(null);
                    setScannerMode("attendance");
                    setScannerOpen(true);
                  }}
                >
                  <Camera className="h-4 w-4" />
                  Mark Attendance (Scan QR)
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Camera QR Scanner Dialog */}
      <Dialog open={scannerOpen} onOpenChange={setScannerOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              {scannerMode === "attendance" ? "Scan Attendance QR" : "Scan Class QR"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {scannerMode === "attendance"
                ? "Point your camera at the 40-second attendance QR code displayed by your teacher."
                : "Align the QR code shown by your teacher inside the frame."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {cameraError ? (
              <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-5 text-center space-y-3">
                <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
                <p className="text-xs text-destructive leading-relaxed">{cameraError}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => setScannerAttempt((n) => n + 1)}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry Camera
                </Button>
              </div>
            ) : (
              <div className="relative mx-auto aspect-square w-full max-w-[280px] overflow-hidden rounded-2xl border border-border bg-sidebar">
                <div id={QR_READER_ID} className="h-full w-full" />
                {/* Viewfinder corner brackets */}
                <div className="pointer-events-none absolute inset-6">
                  <span className="absolute top-0 left-0 h-5 w-5 border-t-2 border-l-2 border-primary rounded-tl-md" />
                  <span className="absolute top-0 right-0 h-5 w-5 border-t-2 border-r-2 border-primary rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-primary rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-primary rounded-br-md" />
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
