import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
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
import { BookOpen, Calendar, Heart, ClipboardList, QrCode, ArrowUpRight, Camera } from "lucide-react";
import { Html5Qrcode } from "html5-qrcode";
import { toast } from "sonner";

interface EnrolledClassSummary {
  classData: Class;
  attendanceRate: number;
  behaviourPoints: number;
  gradedTasks: Array<{ task: Task; score: number }>;
}

const QR_READER_ID = "student-qr-reader";

export default function StudentPortalPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [summaries, setSummaries] = useState<EnrolledClassSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [joinLinkInput, setJoinLinkInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const navigateFromJoinUrl = useCallback(
    (rawUrl: string): boolean => {
      try {
        const url = new URL(rawUrl.trim(), window.location.origin);
        const classId = url.searchParams.get("classId");
        const token = url.searchParams.get("token");
        if (!classId || !token) return false;
        navigate(`/join?classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(token)}`);
        return true;
      } catch {
        return false;
      }
    },
    [navigate]
  );

  const handleOpenJoinLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!navigateFromJoinUrl(joinLinkInput)) {
      toast.error("Please paste a valid QR join link");
    }
  };

  useEffect(() => {
    if (!scannerOpen) {
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {}).finally(() => {
          scannerRef.current = null;
        });
      }
      setCameraError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        const scanner = new Html5Qrcode(QR_READER_ID);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (navigateFromJoinUrl(decodedText)) {
              setScannerOpen(false);
            } else {
              toast.error("Invalid Mark Me QR code");
            }
          },
          () => {}
        );
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? err.message
              : "Camera access denied or unavailable. You can paste the join link instead."
          );
        }
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {}).finally(() => {
          scannerRef.current = null;
        });
      }
    };
  }, [scannerOpen, navigateFromJoinUrl]);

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
      for (const studentRecord of myRecords) {
        const cls = classes.find((c) => c.id === studentRecord.classId);
        if (!cls) continue;
        const [att, beh]: [Attendance[], Behaviour[]] = await Promise.all([
          getAttendanceByClass(cls.id),
          getBehaviourByClass(cls.id),
        ]);
        const myAtt = att.filter((a) => a.studentId === studentRecord.id);
        const myBeh = beh.filter((b) => b.studentId === studentRecord.id);
        const classTasks = tasks.filter((t) => t.classId === cls.id);
        const myGrades = grades.filter((g: Grade) => g.studentId === studentRecord.id);

        const gradedTasks = classTasks
          .map((task) => {
            const g = myGrades.find((gr) => gr.taskId === task.id);
            return g ? { task, score: g.score } : null;
          })
          .filter((x): x is { task: Task; score: number } => x !== null);

        results.push({
          classData: cls,
          attendanceRate: myAtt.length > 0 ? Math.round(calculateAttendanceRate(myAtt, excusedAsPresent) * 100) : 100,
          behaviourPoints: calculateStudentBehaviourPoints(myBeh, myAtt),
          gradedTasks,
        });
      }

      setSummaries(results);
      setLoading(false);
    }

    loadStudentData();
  }, [profile]);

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
        <Button variant="glow" className="gap-2 px-5" onClick={() => setScannerOpen(true)}>
          <Camera className="h-4 w-4" />
          <span>Scan Class QR</span>
          <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4">
              <form onSubmit={handleOpenJoinLink} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <QrCode className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={joinLinkInput}
                    onChange={(e) => setJoinLinkInput(e.target.value)}
                    placeholder="Or paste class QR join link..."
                    className="pl-9"
                  />
                </div>
                <Button type="submit" variant="outline" className="gap-1.5">
                  <span>Join via Link</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </form>
            </CardContent>
          </Card>

          {summaries.length === 0 ? (
            <Card className="min-h-[360px] flex items-center justify-center">
              <CardContent className="text-center py-12 px-6 max-w-md space-y-2">
                <div className="h-12 w-12 rounded-2xl bg-sage-panel flex items-center justify-center mx-auto mb-4">
                  <BookOpen className="h-5 w-5 text-foreground/80" />
                </div>
                <h3 className="text-lg font-bold text-foreground">No enrolled classes found yet.</h3>
                <p className="text-sm text-muted-foreground">
                  Tap &ldquo;Scan Class QR&rdquo; to scan your teacher&apos;s live QR code and request entry to a class.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {summaries.map(({ classData, attendanceRate, behaviourPoints, gradedTasks }) => (
                <Card key={classData.id}>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center justify-between text-base">
                      <span className="truncate">{classData.name}</span>
                      {classData.subject && <Badge variant="secondary">{classData.subject}</Badge>}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="h-4 w-4" /> Attendance
                      </span>
                      <span className="font-mono font-semibold tabular-nums">{attendanceRate}%</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <Heart className="h-4 w-4" /> Behaviour Points
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {behaviourPoints} / {BASE_BEHAVIOUR_POINTS}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-border/60">
                      <span className="flex items-center gap-2 text-muted-foreground">
                        <ClipboardList className="h-4 w-4" /> Graded Tasks
                      </span>
                      <span className="font-mono font-semibold tabular-nums">{gradedTasks.length}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <EditorialGuidePanel
          eyebrow="Student Profile"
          number={String(summaries.length).padStart(2, "0")}
          title="Your academic overview."
          description="Scan your teacher's 40-second QR code to join a class, then track attendance, behaviour points, and grades here."
          highlights={[
            "Role: Student",
            `Enrolled classes: ${summaries.length}`,
            "Tap Scan Class QR to join.",
          ]}
          footer="Mark Me · Student"
        />
      </div>

      {/* Camera QR Scanner Dialog */}
      <Dialog open={scannerOpen} onOpenChange={setScannerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              Scan Class QR Code
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {cameraError ? (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive">
                {cameraError}
              </div>
            ) : (
              <div
                id={QR_READER_ID}
                className="w-full overflow-hidden rounded-xl border border-border bg-black/90 min-h-[260px]"
              />
            )}
            <p className="text-xs text-muted-foreground text-center">
              Point your camera at the QR code shown by your teacher.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
