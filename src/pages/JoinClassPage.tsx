import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { useAuth } from "@/contexts/AuthContext";
import { consumeAndSendJoinRequest, consumeAttendanceQr, getJoinQrPreview } from "@/lib/qrEnrollment";
import { extractStudentSapId } from "@/lib/studentUtils";
import { getSafeErrorMessage } from "@/lib/utils";
import { QrCode, CheckCircle2, AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function JoinClassPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [qrParams] = useState(() => ({
    qrType: searchParams.get("type") === "attendance" ? ("attendance" as const) : ("enroll" as const),
    classId: searchParams.get("classId") || "",
    token: searchParams.get("token") || "",
  }));
  const { qrType, classId, token } = qrParams;

  // Scrub single-use QR token and classId from browser URL bar/history immediately
  useEffect(() => {
    if (window.location.search) {
      window.history.replaceState({}, "", "/join");
    }
  }, []);

  const extractedSapId = extractStudentSapId(profile?.email);
  const [rollNumber, setRollNumber] = useState(() => extractedSapId ?? "");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (extractedSapId) {
      setRollNumber((prev) => prev || extractedSapId);
    }
  }, [extractedSapId]);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [targetClassName, setTargetClassName] = useState<string | null>(null);
  const [targetTeacherName, setTargetTeacherName] = useState<string | null>(null);

  useEffect(() => {
    if (qrType !== "enroll" || !classId || !token) return;
    let active = true;
    void getJoinQrPreview(token, classId).then((info) => {
      if (!active || !info) return;
      setTargetClassName(info.className);
      if (info.teacherName) setTargetTeacherName(info.teacherName);
    });
    return () => {
      active = false;
    };
  }, [qrType, classId, token]);

  // Auto-submit attendance QR immediately when scanned
  useEffect(() => {
    if (qrType !== "attendance" || !profile || !classId || !token || doneMessage || error) return;
    let active = true;
    setSubmitting(true);
    consumeAttendanceQr({
      classId,
      token,
      studentName: profile.displayName,
      studentEmail: profile.email,
    })
      .then((scan) => {
        if (!active) return;
        const subjectPart = scan.subjectName ? `${scan.subjectName} — ` : "";
        const timePart = scan.lectureTime ? ` (${scan.lectureTime})` : "";
        const statusLabel = scan.status === "late" ? "Late (-1 behaviour pt)" : "Present";
        setDoneMessage(
          `Marked ${statusLabel} for ${subjectPart}Lecture ${String(scan.lectureNumber).padStart(2, "0")}${timePart} on ${scan.date}.`
        );
        toast.success(`Attendance marked (${statusLabel})!`);
      })
      .catch((err) => {
        if (!active) return;
        const msg = getSafeErrorMessage(err, "Failed to mark attendance.");
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (active) setSubmitting(false);
      });
    return () => {
      active = false;
    };
  }, [qrType, profile, classId, token, doneMessage, error]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !classId || !token) return;
    const resolvedRoll = rollNumber.trim() || extractedSapId || "";
    if (!resolvedRoll) {
      toast.error("Roll Number (SAP ID) is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const req = await consumeAndSendJoinRequest({
        classId,
        token,
        studentName: profile.displayName,
        studentEmail: profile.email,
        rollNumber: resolvedRoll,
      });
      setDoneMessage(`Your request to join ${req.className} has been submitted.`);
      toast.success("Join request sent to teacher!");
    } catch (err) {
      const message = getSafeErrorMessage(err, "Failed to process QR code.");
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex items-start gap-3 pb-3 sm:pb-4 border-b border-border">
        <Button variant="ghost" size="icon" onClick={() => navigate("/")} className="hidden md:inline-flex mt-1">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
            {qrType === "attendance" ? "QR Attendance" : "QR Class Enrollment"}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            {qrType === "attendance" ? "Mark Attendance" : "Join Class"}
          </h1>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <Card className="p-5 sm:p-8">
          <CardContent className="p-0 max-w-md space-y-5">
            {!classId || !token ? (
              <div className="flex items-start gap-3 text-sm text-destructive">
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
                <p>Invalid QR link. Please scan the live QR code shown by your teacher.</p>
              </div>
            ) : doneMessage ? (
              <div className="space-y-4">
                <div className="h-12 w-12 rounded-2xl bg-primary/20 text-foreground flex items-center justify-center">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="text-xl font-bold text-foreground">
                  {qrType === "attendance" ? "Attendance Marked!" : "Request Sent!"}
                </h2>
                <p className="text-sm text-muted-foreground">{doneMessage}</p>
                <div className="flex flex-wrap gap-2">
                  {qrType === "attendance" && (
                    <Button onClick={() => navigate(`/class/${classId}`)} variant="glow">
                      View Class History
                    </Button>
                  )}
                  <Button onClick={() => navigate("/")} variant="outline">
                    Back to Student Portal
                  </Button>
                </div>
              </div>
            ) : qrType === "attendance" ? (
              <div className="space-y-4">
                {submitting ? (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground py-4">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span>Verifying attendance QR...</span>
                  </div>
                ) : error ? (
                  <div className="space-y-4">
                    <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{error}</span>
                    </div>
                    <Button onClick={() => navigate("/")} variant="outline">
                      Back to Student Portal
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <form onSubmit={handleJoin} className="space-y-4">
                <div className="flex items-center gap-2">
                  <QrCode className="h-5 w-5 text-primary" />
                  <span className="font-semibold text-foreground">Confirm your details</span>
                  <Badge variant="outline" className="ml-auto text-xs font-mono">Single-Use QR</Badge>
                </div>

                {targetClassName && (
                  <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 space-y-0.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                      Joining Class
                    </p>
                    <p className="text-sm font-bold text-foreground truncate">{targetClassName}</p>
                    {targetTeacherName && (
                      <p className="text-xs text-muted-foreground truncate">Instructor: {targetTeacherName}</p>
                    )}
                  </div>
                )}

                {error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="rounded-xl border border-border bg-muted/30 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Verified Student Account
                    </span>
                    <Badge variant="secondary" className="text-[10px]">Google UOL</Badge>
                  </div>
                  <div className="grid gap-1 text-sm">
                    <p className="font-semibold text-foreground truncate">{profile?.displayName || "Student"}</p>
                    <p className="text-xs font-mono text-muted-foreground truncate">{profile?.email || ""}</p>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="joinRoll">Roll Number (SAP ID) *</Label>
                  <Input
                    id="joinRoll"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="e.g., 70123456"
                    required
                  />
                  {extractedSapId && (
                    <p className="text-[11px] text-muted-foreground">
                      Auto-filled from your UOL email — tap to edit if needed.
                    </p>
                  )}
                </div>
                <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:static pt-2">
                  <Button type="submit" variant="glow" size="lg" disabled={submitting} className="w-full gap-2">
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {submitting ? "Sending Request..." : "Send Join Request"}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <EditorialGuidePanel
          eyebrow="Single-Use Security"
          number="40s"
          title="Dynamic QR verification."
          description="Each QR code expires after 40 seconds or immediately after one student scans it."
          highlights={[
            "One scan = one submission.",
            "Auto-rotates every 40s.",
            "Instant verification.",
          ]}
          footer="Mark Me · Verification"
        />
      </div>
    </div>
  );
}
