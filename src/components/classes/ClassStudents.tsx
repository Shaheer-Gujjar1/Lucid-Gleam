import { useEffect, useState, useCallback, useRef } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { QrCode, Pencil, Trash2, Upload, Search, RefreshCw, Check, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import {
  getClass,
  getStudentsByClass,
  addStudent,
  updateStudent,
  deleteStudent,
  Student,
} from "@/lib/db";
import { getDuplicateNameStudentIds, getStudentDisplayName, isDuplicateStudent } from "@/lib/studentUtils";
import {
  QR_EXPIRY_SECONDS,
  QrJoinToken,
  JoinRequest,
  createJoinToken,
  invalidateJoinToken,
  subscribeToJoinToken,
  subscribeToClassJoinRequests,
  updateJoinRequestStatus,
} from "@/lib/qrEnrollment";

interface ClassStudentsProps {
  classId: string;
  onDataChange?: () => void;
}

export function ClassStudents({ classId, onDataChange }: ClassStudentsProps) {
  const [className, setClassName] = useState("Class");
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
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
    setLoading(false);
  }, [classId]);

  useEffect(() => {
    loadStudents();
    const unsubRequests = subscribeToClassJoinRequests(classId, setJoinRequests);
    return unsubRequests;
  }, [classId, loadStudents]);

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
    const duplicateCheck = isDuplicateStudent(
      req.studentName,
      req.rollNumber,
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
      rollNumber: req.rollNumber,
      photo: req.studentPhoto,
    });
    await updateJoinRequestStatus(req.id, "approved");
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

    if (isRollNumberRequired && !formData.rollNumber.trim()) {
      toast.error("Roll number is required when a student with the same name exists");
      return;
    }

    const duplicateCheck = isDuplicateStudent(
      formData.name,
      formData.rollNumber || undefined,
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
      rollNumber: formData.rollNumber,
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
      rollNumber: student.rollNumber || "",
      photo: student.photo || "",
    });
  };

  const handleDelete = async () => {
    if (deleteId) {
      await deleteStudent(deleteId);
      toast.success("Student deleted");
      setDeleteId(null);
      loadStudents();
      onDataChange?.();
    }
  };

  const duplicateNameIds = getDuplicateNameStudentIds(students);
  const filteredStudents = students.filter((s) =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const joinUrl = activeQr
    ? `${window.location.origin}/join?classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(activeQr.token)}`
    : "";

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
                  {req.studentPhoto ? (
                    <img
                      src={req.studentPhoto}
                      alt={req.studentName}
                      className="h-10 w-10 rounded-full object-cover shrink-0 ring-2 ring-primary/20"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sage-panel text-sm font-bold text-foreground">
                      {req.studentName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm text-foreground truncate">{req.studentName}</p>
                      {req.rollNumber && (
                        <Badge variant="secondary" className="text-[11px] font-mono">
                          {req.rollNumber}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">{req.studentEmail}</p>
                    <p className="text-[11px] text-muted-foreground/80">
                      Requested {new Date(req.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button size="sm" onClick={() => handleApproveRequest(req)} className="gap-1.5 h-8 text-xs">
                    <Check className="h-3.5 w-3.5" /> Accept
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => handleRejectRequest(req)} className="gap-1.5 h-8 text-xs text-destructive">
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStudents.map((student) => (
            <Card key={student.id} className="group hover-lift">
              <CardContent className="p-5">
                <div className="flex items-start gap-3.5">
                  {student.photo ? (
                    <img
                      src={student.photo}
                      alt={student.name}
                      className="h-12 w-12 rounded-full object-cover ring-2 ring-primary/20"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sage-panel text-lg font-bold text-foreground">
                      {student.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-card-foreground truncate">
                      {getStudentDisplayName(student, duplicateNameIds)}
                    </h3>
                    {student.rollNumber && (
                      <p className="text-xs text-muted-foreground">Roll No: {student.rollNumber}</p>
                    )}
                    {student.email && (
                      <p className="text-xs text-muted-foreground truncate">{student.email}</p>
                    )}
                  </div>
                </div>
                <div className="mt-4 flex justify-end gap-1.5 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(student)} aria-label="Edit student">
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleteId(student.id)} aria-label="Delete student">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Dynamic Single-Use 40s QR Enrollment Dialog */}
      <Dialog open={isQrDialogOpen} onOpenChange={setIsQrDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Scan to Join {className}
            </DialogTitle>
          </DialogHeader>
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
        </DialogContent>
      </Dialog>

      {/* Edit Existing Student Dialog */}
      <Dialog
        open={!!editingStudent}
        onOpenChange={(open) => {
          if (!open) {
            setEditingStudent(null);
            setFormData({ name: "", email: "", rollNumber: "", photo: "" });
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Student</DialogTitle>
          </DialogHeader>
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
              <Label htmlFor="rollNumber">Roll Number {isRollNumberRequired ? "*" : "(optional)"}</Label>
              <Input
                id="rollNumber"
                value={formData.rollNumber}
                onChange={(e) => setFormData((p) => ({ ...p, rollNumber: e.target.value }))}
                required={isRollNumberRequired}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingStudent(null)}>Cancel</Button>
              <Button type="submit">Update Student</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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
    </div>
  );
}
