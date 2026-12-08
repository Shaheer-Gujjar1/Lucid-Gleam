import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Html5Qrcode } from "html5-qrcode";
import {
  Camera,
  RefreshCw,
  AlertCircle,
  Flashlight,
  FlashlightOff,
  SwitchCamera,
  X,
  ScanLine,
} from "lucide-react";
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

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraintSet = MediaTrackConstraintSet & { torch?: boolean };

interface QrScannerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  readerId?: string;
}

/**
 * Reusable camera QR scanner dialog with a full-screen mobile viewfinder,
 * glowing corner brackets, animated laser scan line, torch toggle, and
 * camera flip support. Decodes Mark Me attendance and enrollment URLs.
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
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [useFrontCamera, setUseFrontCamera] = useState(false);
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
      setCameraStarting(false);
      setCameraError(null);
      setTorchOn(false);
      setTorchSupported(false);
      return;
    }

    let cancelled = false;
    let processing = false;
    let activeScanner: Html5Qrcode | null = null;

    setCameraStarting(true);
    setCameraError(null);
    setTorchOn(false);
    setTorchSupported(false);

    const frameId = requestAnimationFrame(async () => {
      if (cancelled) return;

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

        const scanConfig = { fps: 15, qrbox: { width: 220, height: 220 } };
        const preferredFacing = useFrontCamera ? "user" : "environment";

        try {
          await scanner.start({ facingMode: preferredFacing }, scanConfig, onDecoded, () => {});
        } catch {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            throw new Error("No camera found on this device.");
          }
          setHasMultipleCameras(cameras.length > 1);
          const fallbackCamera = useFrontCamera && cameras.length > 1 ? cameras[1] : cameras[0];
          await scanner.start(fallbackCamera.id, scanConfig, onDecoded, () => {});
        }

        if (cancelled) {
          await stopSafely(scanner);
          return;
        }

        setCameraStarting(false);

        try {
          const capabilities = scanner.getRunningTrackCapabilities?.() as TorchCapabilities | undefined;
          setTorchSupported(Boolean(capabilities?.torch));
        } catch {
          setTorchSupported(false);
        }

        // Enumerate cameras in background after stream is live so startup never stalls
        Html5Qrcode.getCameras()
          .then((detected) => {
            if (!cancelled) {
              setHasMultipleCameras(detected.length > 1);
            }
          })
          .catch(() => {});
      } catch {
        if (!cancelled) {
          setCameraStarting(false);
          setCameraError("Camera access is unavailable or was denied.");
        }
      }
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(frameId);
      const scanner = activeScanner || scannerRef.current;
      scannerRef.current = null;
      void stopSafely(scanner);
    };
  }, [open, scannerAttempt, useFrontCamera, readerId, navigate, onOpenChange, profile]);

  const handleToggleTorch = async () => {
    const scanner = scannerRef.current;
    if (!scanner || !torchSupported) return;
    const nextTorch = !torchOn;
    try {
      await scanner.applyVideoConstraints({
        advanced: [{ torch: nextTorch } as TorchConstraintSet],
      });
      setTorchOn(nextTorch);
    } catch {
      toast.error("Flashlight is not available on this camera.");
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    setTorchOn(false);
    setUseFrontCamera((prev) => !prev);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-sm:fixed max-sm:inset-0 max-sm:left-0 max-sm:top-0 max-sm:translate-x-0 max-sm:translate-y-0 max-sm:w-screen max-sm:max-w-none max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:rounded-none max-sm:border-0 max-sm:p-0 max-sm:bg-sidebar max-sm:text-sidebar-foreground max-sm:overflow-hidden max-sm:[&>button:last-child]:hidden">
        <DialogHeader className="max-sm:sr-only">
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs">{description}</DialogDescription>
        </DialogHeader>

        {/* Mobile Full-Screen HUD + Desktop Card Container */}
        <div className="relative flex flex-col max-sm:h-full max-sm:w-full max-sm:justify-between">
          {/* Mobile Top Floating HUD */}
          <div className="sm:hidden relative z-20 flex items-start justify-between gap-3 px-4 pt-safe pt-4 pb-3 bg-gradient-to-b from-sidebar/90 via-sidebar/60 to-transparent">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-sidebar-accent/90 border border-sidebar-border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-primary mb-1.5">
                <ScanLine className="h-3 w-3" />
                Mark Me Lens
              </div>
              <h2 className="font-display text-lg font-bold tracking-tight text-sidebar-foreground leading-tight">
                {title}
              </h2>
              <p className="text-xs text-sidebar-foreground/75 mt-0.5 line-clamp-2">
                {description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close scanner"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sidebar-accent/90 border border-sidebar-border text-sidebar-foreground active:scale-95 transition-transform"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {cameraError ? (
            <div className="relative z-20 mx-auto my-auto w-full max-w-xs px-4">
              <div className="rounded-3xl border border-destructive/40 bg-destructive/10 backdrop-blur-md p-6 text-center space-y-3.5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-destructive">Camera Unavailable</p>
                  <p className="text-xs text-muted-foreground max-sm:text-sidebar-foreground/75 leading-relaxed">
                    {cameraError}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs min-h-[40px]"
                    onClick={() => setScannerAttempt((n) => n + 1)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Retry Camera
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="sm:hidden text-xs min-h-[40px] text-sidebar-foreground/80"
                    onClick={() => onOpenChange(false)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            /* Viewfinder Container: Full-bleed on mobile, framed square on desktop */
            <div className="max-sm:absolute max-sm:inset-0 sm:relative sm:mx-auto sm:aspect-square sm:w-full sm:max-w-[300px] sm:overflow-hidden sm:rounded-2xl sm:border sm:border-border bg-sidebar">
              <div id={readerId} className="qr-reader-fill h-full w-full overflow-hidden" />

              {/* Darkened Vignette + Center Square Viewfinder */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-60 w-60 rounded-2xl shadow-[0_0_0_9999px_hsl(146_36%_8%_/_0.58)]">
                  {/* Electric Lime Corner Brackets */}
                  <span className="absolute -top-0.5 -left-0.5 h-7 w-7 border-t-[3px] border-l-[3px] border-primary rounded-tl-xl shadow-[0_0_12px_hsl(var(--primary)/0.6)]" />
                  <span className="absolute -top-0.5 -right-0.5 h-7 w-7 border-t-[3px] border-r-[3px] border-primary rounded-tr-xl shadow-[0_0_12px_hsl(var(--primary)/0.6)]" />
                  <span className="absolute -bottom-0.5 -left-0.5 h-7 w-7 border-b-[3px] border-l-[3px] border-primary rounded-bl-xl shadow-[0_0_12px_hsl(var(--primary)/0.6)]" />
                  <span className="absolute -bottom-0.5 -right-0.5 h-7 w-7 border-b-[3px] border-r-[3px] border-primary rounded-br-xl shadow-[0_0_12px_hsl(var(--primary)/0.6)]" />

                  {/* Animated Laser Scan Line */}
                  <div className="animate-qr-laser absolute left-2 right-2 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-primary to-transparent shadow-[0_0_14px_2px_hsl(var(--primary)/0.85)]" />

                  {cameraStarting && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-sidebar/60 backdrop-blur-[2px] rounded-2xl">
                      <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                      <span className="text-[11px] font-semibold text-sidebar-foreground/90">
                        Starting camera…
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Controls Bar (Torch + Camera Switch) */}
          {!cameraError && (
            <div className="relative z-20 flex items-center justify-center gap-3 px-4 pt-3 pb-safe pb-6 max-sm:bg-gradient-to-t max-sm:from-sidebar/95 max-sm:via-sidebar/70 max-sm:to-transparent sm:pb-0">
              {torchSupported && (
                <Button
                  type="button"
                  variant={torchOn ? "default" : "outline"}
                  size="sm"
                  onClick={handleToggleTorch}
                  className={`gap-2 rounded-full min-h-[44px] px-4 text-xs font-semibold ${
                    torchOn
                      ? "bg-primary text-primary-foreground shadow-[0_0_18px_hsl(var(--primary)/0.45)]"
                      : "max-sm:bg-sidebar-accent/90 max-sm:border-sidebar-border max-sm:text-sidebar-foreground"
                  }`}
                >
                  {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
                  {torchOn ? "Flash On" : "Flashlight"}
                </Button>
              )}

              {hasMultipleCameras && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSwitchCamera}
                  className="gap-2 rounded-full min-h-[44px] px-4 text-xs font-semibold max-sm:bg-sidebar-accent/90 max-sm:border-sidebar-border max-sm:text-sidebar-foreground"
                >
                  <SwitchCamera className="h-4 w-4" />
                  Flip Camera
                </Button>
              )}

              {!torchSupported && !hasMultipleCameras && (
                <span className="inline-flex items-center gap-1.5 rounded-full max-sm:bg-sidebar-accent/85 max-sm:border max-sm:border-sidebar-border sm:bg-muted px-3.5 py-2 text-[11px] font-medium max-sm:text-sidebar-foreground/80 text-muted-foreground">
                  <ScanLine className="h-3.5 w-3.5 text-primary" />
                  Auto-detecting Mark Me QR…
                </span>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
