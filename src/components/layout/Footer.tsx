import { Mail } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto py-4 px-5 sm:px-10 border-t border-border/50">
      <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] tracking-wide text-muted-foreground">
        <span>
          LUCID GLEAM · DESIGNED BY <span className="font-semibold text-foreground">SHAHEER AHMED</span>
        </span>
        <a
          href="mailto:chaudharyshaheer382@gmail.com"
          className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
        >
          <Mail className="h-3 w-3" />
          <span>chaudharyshaheer382@gmail.com</span>
        </a>
      </div>
    </footer>
  );
}
