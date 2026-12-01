import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { signInWithGoogleUOL, ALLOWED_DOMAINS, UserRole } from "@/lib/auth";
import { useAuth } from "@/contexts/AuthContext";
import { ShieldCheck, ArrowUpRight, AlertCircle, Loader2, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/utils";

export default function LoginPage() {
  const { signInDemo } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // TEMP_DEV_DEMO: Remove showDemoRoles state before production
  const [showDemoRoles, setShowDemoRoles] = useState(false);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      const profile = await signInWithGoogleUOL();
      toast.success(`Signed in as ${profile.displayName} (${profile.role})`);
    } catch (err) {
      const message = getSafeErrorMessage(err, "Google sign-in failed. Please try again.");
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-center px-5 py-10">
      <div className="w-full max-w-[1040px] mx-auto space-y-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl overflow-hidden shadow-[0_0_24px_hsl(var(--primary)/0.35)]">
            <img src="/logo.png" alt="Mark Me" className="h-full w-full object-cover" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              University of Lahore · Portal
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight text-foreground">Mark Me</h1>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px] items-stretch">
          <Card className="flex flex-col justify-center p-6 sm:p-10">
            <CardContent className="p-0 space-y-6 max-w-md">
              <div>
                <Badge variant="secondary" className="gap-1.5 text-[11px] font-semibold mb-4">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Google-Only UOL Authentication
                </Badge>
                <h2 className="text-3xl font-extrabold tracking-tight text-foreground">
                  Sign in to your workspace.
                </h2>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  Use your official UOL Google account. Your role (Teacher, Student, or Admin) is detected automatically from your email.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-destructive/40 bg-destructive/10 p-3.5 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <Button
                type="button"
                variant="glow"
                size="lg"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full justify-between px-5"
              >
                <span className="flex items-center gap-2.5">
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary-foreground text-primary text-xs font-extrabold">
                      G
                    </span>
                  )}
                  <span>{loading ? "Signing in..." : "Continue with Google"}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 opacity-80" />
              </Button>

              {/* TEMP_DEV_DEMO: Remove Demo Account block before production */}
              <div className="space-y-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowDemoRoles((prev) => !prev)}
                  className="w-full justify-between text-xs text-muted-foreground"
                >
                  <span className="flex items-center gap-2">
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>Demo Account (Dev · Temporary)</span>
                  </span>
                  <Badge variant="secondary" className="text-[10px]">DEV</Badge>
                </Button>
                {showDemoRoles && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {(["teacher", "student", "admin"] as UserRole[]).map((role) => (
                      <Button
                        key={role}
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="capitalize text-xs"
                        onClick={() => {
                          signInDemo(role);
                          toast.success(`Signed in as Demo ${role}`);
                        }}
                      >
                        {role}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-border space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Allowed UOL Domains
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    @{ALLOWED_DOMAINS.teacher}
                  </Badge>
                  <Badge variant="outline" className="font-mono text-xs">
                    @{ALLOWED_DOMAINS.student}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <EditorialGuidePanel
            eyebrow="Role Detection"
            number="00"
            title="One login for everyone."
            description="Sign in or sign up with a single Google click. No passwords or manual role selection needed."
            highlights={[
              `Teacher: @${ALLOWED_DOMAINS.teacher}`,
              `Student: @${ALLOWED_DOMAINS.student}`,
              "Admin: Authorized UOL admin email.",
            ]}
            footer="Mark Me · UOL Access"
          />
        </div>
      </div>
    </div>
  );
}
