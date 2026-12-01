import { Mail } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto mx-4 sm:mx-8 mb-3 py-3.5 px-4 sm:px-6 rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md shadow-sm">
      <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] tracking-wide text-muted-foreground">
        <span>
          MARK ME · A PRODUCT OF{" "}
          <a
            href="https://quantam-bio.netlify.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-foreground hover:text-primary underline-offset-4 hover:underline transition-colors"
          >
            LUMEN LAB
          </a>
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
