import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";
import { Camera, RefreshCw, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { consumeAttendanceQr } from "@/lib/qrEnrollment";
import { getSafeErrorMessage } from "@/lib/utils";

interface QrScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  readerId?: string;
}

/**
 * Reusable camera QR scanner dialog that decodes Mark Me join/attendance URLs
 * and navigates to `/join` with preserved query parameters.
 */
export function QrScannerDialog({
  open,
  onOpenChange,
  title = "Scan Class QR",
  description = "Align the QR code shown by your teacher inside the frame.",
  readerId = "markme-qr-reader",
}: QrScannerDialogProps) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [scannerAttempt, setScannerAttempt] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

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

    if (!open) {
      setCameraError(null);
      return;
    }

    let cancelled = false;
    let processing = false;
    let activeScanner: Html5Qrcode | null = null;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      setCameraError(null);
      try {
        const scanner = new Html5Qrcode(readerId);
        activeScanner = scanner;
        scannerRef.current = scanner;

        const onDecoded = async (decodedText: string) => {
          if (processing) return;
          try {
            const url = new URL(decodedText.trim(), window.location.origin);
            const classId = url.searchParams.get("classId");
            const token = url.searchParams.get("token");
            const type = url.searchParams.get("type");
            if (!classId || !token) {
              toast.error("Invalid Mark Me QR code");
              return;
            }
            processing = true;
            onOpenChange(false);

            if (type === "attendance" && profile) {
              try {
                const scan = await consumeAttendanceQr({
                  classId,
                  token,
                  studentName: profile.displayName,
                  studentEmail: profile.email,
                });
                const subjectPart = scan.subjectName ? `${scan.subjectName} — ` : "";
                const statusLabel = scan.status === "late" ? "Late (-1 behaviour pt)" : "Present";
                toast.success(
                  `Attendance marked (${statusLabel}) for ${subjectPart}Lecture ${String(scan.lectureNumber).padStart(2, "0")}.`
                );
              } catch (err) {
                toast.error(getSafeErrorMessage(err, "Failed to mark attendance."));
              }
              return;
            }

            const typeParam = type ? `&type=${encodeURIComponent(type)}` : "";
            navigate(`/join?classId=${encodeURIComponent(classId)}&token=${encodeURIComponent(token)}${typeParam}`);
          } catch {
            toast.error("Invalid Mark Me QR code");
          }
        };

        const scanConfig = { fps: 10, qrbox: { width: 210, height: 210 } };

        try {
          await scanner.start({ facingMode: "environment" }, scanConfig, onDecoded, () => {});
        } catch {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error("No camera found on this device.");
          }
          await scanner.start(cameras[0].id, scanConfig, onDecoded, () => {});
        }
        if (cancelled) {
          await stopSafely(scanner);
        }
      } catch {
        if (!cancelled) {
          setCameraError("Camera access is unavailable or was denied.");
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
  }, [open, scannerAttempt, readerId, navigate, onOpenChange, profile]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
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
              <div id={readerId} className="h-full w-full" />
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
  );
}
