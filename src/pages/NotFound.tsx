import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Compass } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12 bg-background text-foreground">
      <Card className="w-full max-w-xl min-h-[400px] flex items-center justify-center relative overflow-hidden border-border/80">
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[220px] w-[220px] rounded-full border border-border/50" />
          <div className="absolute h-[360px] w-[360px] rounded-full border border-border/35" />
          <div className="absolute h-[500px] w-[500px] rounded-full border border-border/20" />
        </div>

        <CardContent className="relative z-10 flex flex-col items-center justify-center py-12 px-6 text-center max-w-md">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-12 w-12 rounded-2xl overflow-hidden shadow-[0_0_24px_hsl(var(--primary)/0.35)]">
              <img src="/logo.png" alt="Mark Me" className="h-full w-full object-cover" />
            </div>
            <div className="h-12 w-12 rounded-2xl bg-sage-panel flex items-center justify-center">
              <Compass className="h-5 w-5 text-foreground/80" />
            </div>
          </div>

          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground mb-2">
            Error 404 · Page Not Found
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            This page could not be found.
          </h1>
          <p className="text-sm text-muted-foreground mt-2.5 leading-relaxed">
            The link or resource you requested does not exist or is unavailable.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-7">
            <Button
              type="button"
              variant="outline"
              className="gap-2"
              onClick={() => navigate(-1)}
            >
              <ArrowLeft className="h-4 w-4" />
              Go Back
            </Button>
            <Button
              type="button"
              variant="glow"
              className="gap-2 px-5"
              onClick={() => navigate("/")}
            >
              <span>Return to Mark Me</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Button>
          </div>

          <p className="mt-8 text-[11px] uppercase tracking-[0.14em] text-muted-foreground/70">
            Mark Me · Lumen Lab
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
