# Lucid Gleam Design System (`DESIGN.md`)

## 1. Core Aesthetic
**Botanical Sage, Deep Forest & Electric Lime Editorial Workspace** — crisp hairline surfaces, generous whitespace, high-contrast typography, and an always-dark vertical icon rail paired with light/dark adaptive main canvases.

---

## 2. Color Tokens (`src/index.css`)

### Brand & Accent Palette (3 Core Colors)
| Role | Light Mode (HSL) | Dark Mode (HSL) | Usage |
|------|-------------------|------------------|-------|
| **Electric Lime (`--primary`)** | `72 84% 68%` (`#D8F26A`) | `72 84% 68%` (`#D8F26A`) | Primary CTAs, active sidebar rail pill, brand `L` badge, active class tab |
| **Deep Forest (`--sidebar-background` / `--primary-foreground`)** | `146 36% 8%` (`#0D1C13`) | `148 36% 6%` (`#0A150E`) | Fixed left icon rail, primary button text, dark profile badge |
| **Botanical Sage (`--sage-panel` / `--secondary`)** | `82 22% 90%` (`#E8EDE0`) | `148 24% 11%` (`#15231B`) | Editorial right-side `EditorialGuidePanel`, icon containers, secondary pills |

### Surfaces & Neutrals
| Token | Light Mode (HSL) | Dark Mode (HSL) | Usage |
|-------|-------------------|------------------|-------|
| `--background` | `72 24% 96%` | `148 33% 5%` | Main app canvas |
| `--foreground` | `146 36% 10%` | `72 20% 94%` | Primary headings & body text |
| `--card` | `72 20% 99%` | `148 28% 8%` | Card & input surfaces |
| `--muted-foreground` | `96 10% 42%` | `100 10% 58%` | Eyebrows, subtitles, secondary metadata |
| `--border` | `80 16% 88%` | `148 20% 15%` | 1px hairline borders on cards, topbar, dividers |
| `--destructive` | `0 72% 50%` | `0 72% 54%` | Delete actions & overdue alerts |

### Chart Palette
- `--chart-1`: `146 45% 28%` (light) / `72 84% 68%` (dark)
- `--chart-2`: `72 78% 55%` (light) / `152 52% 48%` (dark)
- `--chart-3`: `96 24% 48%` (light) / `96 34% 58%` (dark)
- `--chart-4`: `38 82% 52%` (light) / `38 88% 58%` (dark)
- `--chart-5`: `146 18% 56%` (light) / `148 16% 52%` (dark)

---

## 3. Typography (`index.html`, `tailwind.config.ts`, `src/index.css`)
- **Primary / Display Font:** `Plus Jakarta Sans` (400, 500, 600, 700, 800)
- **Monospace / Step Numbers:** `JetBrains Mono` (400, 500, 600)
- **Scale & Hierarchy:**
  - **Page Title (`h1`):** `text-3xl sm:text-4xl font-extrabold tracking-tight`
  - **Eyebrow / Breadcrumb:** `text-[10px]–[11px] font-semibold uppercase tracking-[0.14em]–[0.16em] text-muted-foreground`
  - **Step Indicator (`EditorialGuidePanel`):** `text-5xl font-bold text-muted-foreground/45 tabular-nums`
  - **Body & Tables:** `tracking: -0.01em`, `font-variant-numeric: tabular-nums` on all numbers, counts, marks, and tables.

---

## 4. Components & Layout Specs

### Buttons (`src/components/ui/button.tsx`)
- **Shape & Motion:** `rounded-xl`, `font-semibold`, `active:scale-[0.98]`, `duration-150`.
- **Primary (`default` / `glow`):** Electric Lime (`bg-primary text-primary-foreground`), optional lime shadow on primary page CTAs (`+ Add Institute ↗`).
- **Secondary / Outline:** `border border-border bg-card hover:bg-muted/70`.
- **Ghost / Icon:** `h-9 w-9 rounded-xl`, subtle `hover:bg-muted/70`.

### Cards & Surfaces (`src/components/ui/card.tsx`, `EditorialGuidePanel.tsx`)
- **Card:** `rounded-2xl border border-border bg-card shadow-2xs` — crisp `1px` hairline border, no heavy blur/drop-shadow bloat.
- **Interactive Card (`.hover-lift`):** Subtle `-translate-y-0.5`, `border-primary/40`, `shadow-md` on hover.
- **Editorial Guide Panel (`EditorialGuidePanel`):** `rounded-2xl bg-sage-panel border border-border/50 p-6 sm:p-7`, displays progressive step number (`01` Institutes, `02` Classes, `00`–`08` Class Tabs), title, description, divider, 3-line summary, and footer label.

### App Shell (`AppSidebar.tsx`, `AppLayout.tsx`)
- **Left Icon Rail (`68px` fixed on desktop, Sheet drawer on mobile):** Always Dark Forest (`bg-sidebar`), lime `L` badge at top, glowing lime active nav pills, bottom `SA` avatar + theme toggle.
- **Topbar (`h-16`):** Sticky, `border-b border-border/70`, left uppercase `WORKSPACE / ...` breadcrumb, right `Search anything ⌘K` pill, notification bell, and `SA` profile circle.
- **Content Grid:** `max-w-[1320px] mx-auto`, asymmetric `lg:grid-cols-[1fr_320px]` (or `1fr_290px` inside `ClassDetail`) pairing main workspace content with `EditorialGuidePanel`.
