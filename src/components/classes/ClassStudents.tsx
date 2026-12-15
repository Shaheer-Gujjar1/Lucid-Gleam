import { useEffect, useState, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { UserAvatar } from "@/components/ui/user-avatar";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { LoadMoreBar } from "@/components/ui/load-more-bar";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { QrCode, Pencil, Trash2, Upload, Search, RefreshCw, Check, X, AlertTriangle, Ban, ShieldCheck } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  getClass,
  getStudentsByClass,
  addStudent,
  updateStudent,
  deleteStudent,
  ClassSubject,
  Student,
} from "@/lib/db";
import {
  extractStudentSapId,
  getDuplicateNameStudentIds,
  getStudentDisplayName,
  isDuplicateStudent,
  isSapId,
} from "@/lib/studentUtils";
import {
  QR_EXPIRY_SECONDS,
  QrJoinToken,
  JoinRequest,
  createJoinToken,
  invalidateJoinToken,
  revokeStudentEnrollment,
  subscribeToJoinToken,
  subscribeToClassJoinRequests,
  updateJoinRequestStatus,
} from "@/lib/qrEnrollment";
import {
  StudentBlacklist,
  createStudentBlacklist,
  liftStudentBlacklist,
  publishStudentNotification,
  subscribeToClassBlacklists,
} from "@/lib/studentNotificationsAndBlacklist";

interface ClassStudentsProps {
  classId: string;
  onDataChange?: () => void;
}

export function ClassStudents({ classId, onDataChange }: ClassStudentsProps) {
  const [className, setClassName] = useState("Class");
  const [subjects, setSubjects] = useState<ClassSubject[]>([]);
  const { profile } = useAuth();
  const [students, setStudents] = useState<Student[]>([]);
  const [blacklists, setBlacklists] = useState<StudentBlacklist[]>([]);
  const [warningStudent, setWarningStudent] = useState<Student | null>(null);
  const [warningMessage, setWarningMessage] = useState("");
  const [blacklistStudent, setBlacklistStudent] = useState<Student | null>(null);
  const [blacklistSubjectId, setBlacklistSubjectId] = useState("__general__");
  const [blacklistLectures, setBlacklistLectures] = useState("1");
  const [blacklistReason, setBlacklistReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [visibleCount, setVisibleCount] = useState(20);
  const [isQrDialogOpen, setIsQrDialogOpen] = useState(false);
  const [activeQr, setActiveQr] = useState<QrJoinToken | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(QR_EXPIRY_SECONDS);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const rotatingRef = useRef(false);

  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    rollNumber: "",
    photo: "",
  });

  const isRollNumberRequired = (() => {
    if (!formData.name.trim()) return false;
    const normalizedName = formData.name.toLowerCase().trim();
    return students.some(
      (s) => s.name.toLowerCase().trim() === normalizedName && s.id !== editingStudent?.id
    );
  })();

  const loadStudents = useCallback(async () => {
    const [data, cls] = await Promise.all([getStudentsByClass(classId), getClass(classId)]);
    setStudents(data);
    if (cls?.name) setClassName(cls.name);
    setSubjects(cls?.subjects ?? []);
    setLoading(false);
  }, [classId]);

  useEffect(() => {
    loadStudents();
    const unsubRequests = subscribeToClassJoinRequests(classId, setJoinRequests);
    const unsubBlacklists = subscribeToClassBlacklists(classId, setBlacklists);
    return () => {
      unsubRequests();
      unsubBlacklists();
    };
  }, [classId, loadStudents, profile?.uid]);

  const generateFreshQr = useCallback(
    (previousToken?: string) => {
      if (rotatingRef.current) return;
      rotatingRef.current = true;
      try {
        if (previousToken) {
          void invalidateJoinToken(previousToken);
        }
        const next = createJoinToken(classId, className);
        setActiveQr(next);
        setSecondsLeft(QR_EXPIRY_SECONDS);
      } finally {
        rotatingRef.current = false;
      }
    },
    [classId, className]
  );

  // Manage 40s expiry countdown & single-use invalidation while QR dialog is open
  useEffect(() => {
    if (!isQrDialogOpen) {
      if (activeQr) {
        invalidateJoinToken(activeQr.token);
        setActiveQr(null);
      }
      rotatingRef.current = false;
      return;
    }

    if (!activeQr) {
      generateFreshQr();
      return;
    }

    const unsubToken = subscribeToJoinToken(activeQr.token, (usedBy) => {
      if (rotatingRef.current) return;
      toast.info(`QR used by ${usedBy || "a student"} — generating new QR code`);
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

  const handleApproveRequest = async (req: JoinRequest) => {
    const resolvedRollNumber = req.rollNumber?.trim() || extractStudentSapId(req.studentEmail);
    const duplicateCheck = isDuplicateStudent(
      req.studentName,
      resolvedRollNumber,
      classId,
      students
    );
    if (duplicateCheck.isDuplicate) {
      toast.error(duplicateCheck.reason);
      return;
    }

    await addStudent({
      classId,
      name: req.studentName,
      email: req.studentEmail,
      rollNumber: resolvedRollNumber,
      photo: req.studentPhoto,
    });
    await updateJoinRequestStatus(req.id, "approved");
    if (req.studentEmail) {
      const cls = await getClass(classId);
      const classLabel =
        [cls?.name || req.className || className, cls?.subject].filter(Boolean).join(" · ") ||
        className;
      const teacherLabel = profile?.displayName?.trim() || profile?.email || "Your teacher";
      publishStudentNotification({
        classId,
        className: classLabel,
        studentEmail: req.studentEmail,
        kind: "approved",
        title: `Enrollment Approved · ${classLabel}`,
        message: `${teacherLabel} accepted your request to join ${classLabel}.`,
      });
    }
    setJoinRequests((prev) => prev.filter((r) => r.id !== req.id));
    toast.success(`${req.studentName} enrolled in class`);
    loadStudents();
    onDataChange?.();
  };

  const handleRejectRequest = async (req: JoinRequest) => {
    await updateJoinRequestStatus(req.id, "rejected");
    setJoinRequests((prev) => prev.filter((r) => r.id !== req.id));
    toast.info(`Rejected request from ${req.studentName}`);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData((prev) => ({ ...prev, photo: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent || !formData.name.trim()) return;

    const resolvedRoll = formData.rollNumber.trim() || extractStudentSapId(formData.email) || "";
    if (!resolvedRoll) {
      toast.error("Roll number (SAP ID) is required");
      return;
    }

    const duplicateCheck = isDuplicateStudent(
      formData.name,
      resolvedRoll,
      classId,
      students,
      editingStudent.id
    );
    if (duplicateCheck.isDuplicate) {
      toast.error(duplicateCheck.reason);
      return;
    }

    await updateStudent({
      ...editingStudent,
      name: formData.name,
      email: formData.email,
      rollNumber: resolvedRoll,
      photo: formData.photo,
    });
    toast.success("Student updated successfully");
    setEditingStudent(null);
    setFormData({ name: "", email: "", rollNumber: "", photo: "" });
    loadStudents();
    onDataChange?.();
  };

  const handleEdit = (student: Student) => {
    setEditingStudent(student);
    setFormData({
      name: student.name,
      email: student.email || "",
      rollNumber: student.rollNumber || extractStudentSapId(student.email) || "",
      photo: student.photo || "",
    });
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const targetStudent = students.find((s) => s.id === deleteId);
    await deleteStudent(deleteId);

    if (targetStudent?.email) {
      const cls = await getClass(classId);
      const classLabel =
        [cls?.name, cls?.subject].filter(Boolean).join(" · ") || className || "the class";
      const teacherName =
        (!isSapId(profile?.displayName) ? profile?.displayName?.trim() : undefined) ||
        (!isSapId(cls?.teacherName) ? cls?.teacherName?.trim() : undefined) ||
        "your teacher";

      await revokeStudentEnrollment({
        classId,
        className: classLabel,
        studentName: targetStudent.name,
        studentEmail: targetStudent.email,
      });

      publishStudentNotification({
        classId,
        className: classLabel,
        studentEmail: targetStudent.email,
        kind: "kicked",
        title: "Removed from class",
        message: `You've been kicked of ${classLabel} by ${teacherName}`,
      });
    }

    toast.success("Student deleted");
    setDeleteId(null);
    loadStudents();
    onDataChange?.();
  };

  const duplicateNameIds = getDuplicateNameStudentIds(students);
  const filteredStudents = students.filter((s) =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const joinUrl = activeQr
    ? `${window.location.origin}/join?classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(activeQr.token)}`
    : "";

  if (loading) {
    return <PageSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Mobile Deep Forest Roster Summary Card */}
      <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/15 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              02 · Student Roster
            </p>
            <h2 className="font-display text-xl font-extrabold tracking-tight mt-1">
              {students.length} Enrolled
            </h2>
            <p className="text-xs text-sidebar-foreground/70 mt-0.5 truncate">
              {joinRequests.length} pending · {blacklists.filter((b) => b.active && b.consumedLectureKeys.length < b.totalLectures).length} active bans
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsQrDialogOpen(true)}
            className="shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 px-3.5 h-9 text-xs font-bold shadow-[0_0_16px_hsl(var(--primary)/0.35)]"
          >
            <QrCode className="h-3.5 w-3.5" />
            Enroll QR
          </Button>
        </div>
        <div className="relative mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
            <p className="font-mono text-sm font-bold text-sidebar-foreground tabular-nums">{students.length}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Students</p>
          </div>
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
            <p className="font-mono text-sm font-bold text-primary tabular-nums">{joinRequests.length}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Pending</p>
          </div>
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
            <p className="font-mono text-sm font-bold text-sidebar-foreground tabular-nums">
              {blacklists.filter((b) => b.active && b.consumedLectureKeys.length < b.totalLectures).length}
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Bans</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search students..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Button variant="glow" className="gap-2" onClick={() => setIsQrDialogOpen(true)}>
          <QrCode className="h-4 w-4" />
          Add Student (QR)
        </Button>
      </div>

      {/* Pending Join Requests */}
      <Card className={joinRequests.length > 0 ? "border-primary/40" : ""}>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-base">
            <span>Join Requests</span>
            <Badge variant={joinRequests.length > 0 ? "default" : "outline"} className="font-mono text-xs tabular-nums">
              {joinRequests.length} pending
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {joinRequests.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No pending student requests. Show the QR code above so students can request to join {className}.
            </p>
          ) : (
            joinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-background/60"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    photoURL={req.studentPhoto}
                    name={req.studentName}
                    email={req.studentEmail}
                    className="h-10 w-10 ring-2 ring-primary/20"
                    textClassName="text-sm"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm text-foreground truncate">{req.studentName}</p>
                      {(req.rollNumber || extractStudentSapId(req.studentEmail)) && (
                        <Badge variant="secondary" className="text-[11px] font-mono">
                          {req.rollNumber || extractStudentSapId(req.studentEmail)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{req.studentEmail}</p>
                    <p className="text-[11px] text-muted-foreground/80">
                      Requested {new Date(req.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <Button size="sm" onClick={() => handleApproveRequest(req)} className="flex-1 sm:flex-initial gap-1.5 h-9 sm:h-8 text-xs">
                    <Check className="h-3.5 w-3.5" /> Accept
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleRejectRequest(req)} className="flex-1 sm:flex-initial gap-1.5 h-9 sm:h-8 text-xs text-destructive">
                    <X className="h-3.5 w-3.5" /> Reject
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {filteredStudents.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <div className="h-12 w-12 rounded-2xl bg-sage-panel flex items-center justify-center mb-4">
              <QrCode className="h-6 w-6 text-foreground/80" />
            </div>
            <p className="text-base font-semibold text-foreground">
              {students.length === 0 ? "No students enrolled yet." : "No students match your search."}
            </p>
            {students.length === 0 && (
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Click &ldquo;Add Student (QR)&rdquo; to show a single-use 40-second QR code for students to scan and request entry.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredStudents.slice(0, visibleCount).map((student) => {
              const studentBans = blacklists.filter(
                (b) =>
                  b.active &&
                  b.consumedLectureKeys.length < b.totalLectures &&
                  (b.studentId === student.id ||
                    (student.email && b.studentEmail.toLowerCase() === student.email.toLowerCase()))
              );
              return (
              <Card key={student.id} className="cv-auto group hover-lift">
              <CardContent className="p-5">
                <div className="flex items-start gap-3.5">
                  <UserAvatar
                    photoURL={student.photo}
                    name={student.name}
                    email={student.email}
                    className="h-12 w-12 ring-2 ring-primary/20"
                    textClassName="text-base"
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-card-foreground truncate">
                      {getStudentDisplayName(student, duplicateNameIds)}
                    </h3>
                    {(student.rollNumber || extractStudentSapId(student.email)) && (
                      <p className="text-xs text-muted-foreground">
                        Roll No: {student.rollNumber || extractStudentSapId(student.email)}
                      </p>
                    )}
                    {student.email && (
                      <p className="text-xs text-muted-foreground truncate">{student.email}</p>
                    )}
                  </div>
                </div>
                {studentBans.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {studentBans.map((ban) => (
                      <div
                        key={ban.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="text-destructive font-medium truncate">
                          Banned: {ban.subjectName} ({ban.consumedLectureKeys.length}/{ban.totalLectures} lec)
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px] gap-1 shrink-0"
                          onClick={() => {
                            liftStudentBlacklist(ban.id, className);
                            toast.success(`Allowed ${student.name} back in ${ban.subjectName}`);
                          }}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Allow Back
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-4 pt-3 border-t border-border/50 sm:border-0 sm:pt-0 grid grid-cols-4 gap-1 sm:flex sm:justify-end sm:gap-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-amber-600 dark:text-amber-400"
                    onClick={() => {
                      setWarningStudent(student);
                      setWarningMessage("");
                    }}
                    title="Send Warning"
                    aria-label="Send warning"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => {
                      setBlacklistStudent(student);
                      setBlacklistSubjectId(subjects[0]?.id ?? "__general__");
                      setBlacklistLectures("1");
                      setBlacklistReason("");
                    }}
                    title="Blacklist from Subject (1-4 Lectures)"
                    aria-label="Blacklist student"
                  >
                    <Ban className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(student)} aria-label="Edit student">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleteId(student.id)} aria-label="Delete student">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
            );
          })}
          </div>
          <LoadMoreBar
            visibleCount={Math.min(visibleCount, filteredStudents.length)}
            totalCount={filteredStudents.length}
            onShowMore={() => setVisibleCount((c) => c + 20)}
            itemLabel="students"
          />
        </>
      )}

      {/* Dynamic Single-Use 40s QR Enrollment Dialog */}
      <ResponsiveDialog open={isQrDialogOpen} onOpenChange={setIsQrDialogOpen}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Scan to Join {className}
            </ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <div className="flex flex-col items-center space-y-4 py-2">
            <div className="rounded-2xl border border-border bg-white p-5 shadow-xs">
              {joinUrl ? (
                <QRCodeSVG value={joinUrl} size={220} level="M" />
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

      {/* Edit Existing Student Dialog */}
      <ResponsiveDialog
        open={!!editingStudent}
        onOpenChange={(open) => {
          if (!open) {
            setEditingStudent(null);
            setFormData({ name: "", email: "", rollNumber: "", photo: "" });
          }
        }}
      >
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Edit Student</ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="flex flex-col items-center gap-4">
              <div className="relative">
                {formData.photo ? (
                  <img src={formData.photo} alt="Preview" className="h-24 w-24 rounded-full object-cover ring-4 ring-primary/20" />
                ) : (
                  <div className="flex h-24 w-24 items-center justify-center rounded-full bg-muted">
                    <Upload className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
                <label
                  htmlFor="photo-upload"
                  className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg"
                >
                  <Pencil className="h-4 w-4" />
                </label>
                <input id="photo-upload" type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Name *</Label>
              <Input id="name" value={formData.name} onChange={(e) => setFormData((p) => ({ ...p, name: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={formData.email} onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rollNumber">Roll Number (SAP ID) *</Label>
              <Input
                id="rollNumber"
                value={formData.rollNumber}
                onChange={(e) => setFormData((p) => ({ ...p, rollNumber: e.target.value }))}
                placeholder="e.g., 70123456"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingStudent(null)}>Cancel</Button>
              <Button type="submit">Update Student</Button>
            </div>
          </form>
        </ResponsiveDialogContent>
      </ResponsiveDialog>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Student?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this student and all their grades. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Send Warning Dialog */}
      <ResponsiveDialog open={!!warningStudent} onOpenChange={(open) => !open && setWarningStudent(null)}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Send Warning to {warningStudent?.name}
            </ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!warningStudent?.email) {
                toast.error("Student email is required to deliver notifications.");
                return;
              }
              if (!warningMessage.trim()) {
                toast.error("Please enter a warning message.");
                return;
              }
              publishStudentNotification({
                classId,
                className,
                studentEmail: warningStudent.email,
                kind: "warning",
                title: `Warning · ${className}`,
                message: warningMessage.trim(),
              });
              toast.success(`Warning sent to ${warningStudent.name}`);
              setWarningStudent(null);
              setWarningMessage("");
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="warning-msg">Warning Message *</Label>
              <Textarea
                id="warning-msg"
                rows={3}
                value={warningMessage}
                onChange={(e) => setWarningMessage(e.target.value)}
                placeholder="Write a clear warning or notice for this student..."
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setWarningStudent(null)}>
                Cancel
              </Button>
              <Button type="submit">Send Warning</Button>
            </div>
          </form>
        </ResponsiveDialogContent>
      </ResponsiveDialog>

      {/* Subject Blacklist Dialog */}
      <ResponsiveDialog open={!!blacklistStudent} onOpenChange={(open) => !open && setBlacklistStudent(null)}>
        <ResponsiveDialogContent className="sm:max-w-md">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle className="flex items-center gap-2 text-destructive">
              <Ban className="h-5 w-5" />
              Blacklist {blacklistStudent?.name}
            </ResponsiveDialogTitle>
          </ResponsiveDialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!blacklistStudent?.email) {
                toast.error("Student email is required for blacklist enforcement.");
                return;
              }
              const sub = subjects.find((s) => s.id === blacklistSubjectId);
              createStudentBlacklist({
                classId,
                className,
                studentId: blacklistStudent.id,
                studentEmail: blacklistStudent.email,
                studentName: blacklistStudent.name,
                subjectId: sub?.id ?? "__general__",
                subjectName: sub?.name ?? "General Lecture",
                totalLectures: Number(blacklistLectures) || 1,
                reason: blacklistReason.trim() || undefined,
              });
              toast.success(
                `${blacklistStudent.name} blacklisted from ${sub?.name ?? "General Lecture"} for ${blacklistLectures} lecture(s)`
              );
              setBlacklistStudent(null);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Subject</Label>
              <Select value={blacklistSubjectId} onValueChange={setBlacklistSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select subject" />
                </SelectTrigger>
                <SelectContent>
                  {subjects.length > 0 ? (
                    subjects.map((sub) => (
                      <SelectItem key={sub.id} value={sub.id}>
                        {sub.name}
                      </SelectItem>
                    ))
                  ) : (
                    <SelectItem value="__general__">General Lecture (All)</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Ban Duration (Next 1–4 Lectures)</Label>
              <Select value={blacklistLectures} onValueChange={setBlacklistLectures}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Next 1 Lecture</SelectItem>
                  <SelectItem value="2">Next 2 Lectures</SelectItem>
                  <SelectItem value="3">Next 3 Lectures</SelectItem>
                  <SelectItem value="4">Next 4 Lectures</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Attendance QR will be rejected, student will be marked Absent (-2 behaviour pts/lecture), and you can lift the ban early at any time.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ban-reason">Reason (optional)</Label>
              <Input
                id="ban-reason"
                value={blacklistReason}
                onChange={(e) => setBlacklistReason(e.target.value)}
                placeholder="e.g. Repeated disruption during lecture"
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setBlacklistStudent(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive">
                Confirm Blacklist
              </Button>
            </div>
          </form>
        </ResponsiveDialogContent>
      </ResponsiveDialog>
    </div>
  );
}
