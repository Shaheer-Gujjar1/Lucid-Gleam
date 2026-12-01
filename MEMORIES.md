# Project Memories

- This repository (`Lucid-Gleam`) was cloned from GitHub and rebranded as **Mark Me**.
- **Design System (`DESIGN.md`):** Botanical Sage, Deep Forest & Electric Lime editorial workspace — fixed 68px dark forest icon rail (`AppSidebar`), slim topbar with `WORKSPACE / ...` breadcrumbs and `⌘K` search pill, numbered step-by-step workflow tabs (`01`–`08`) in `ClassDetail`, and `EditorialGuidePanel` across Institutes (`01`), Classes (`02`), and all Class tabs (`00`–`08`).
- **Grading & Task Rules:** `src/lib/marksBudget.ts` enforces a 100-mark class budget across `MarksSheet` and `ClassTasks` (opt-out via `Include in Marks Sheet`), `Attendance + Behaviour <= 50` in `MarksSheet`, a 100-point behaviour system (5-level Likert scale + `-1` pt per Late attendance) with customisable `Excused = Present/Absent` per class, `Lab Assessment` + `Other` (50-char custom label) task types, and a category dropdown in `MarksSheet` sessional columns.
- **Pending Fixes:** Incomplete cascade deletes (`db.ts`), missing `emitDataChange` calls, incomplete `BackupRestore`, dead reminder settings, and bundle code-splitting are still pending.
