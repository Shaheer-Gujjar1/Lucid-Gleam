# Project Memories

- This repository (`Lucid-Gleam`) was cloned from GitHub and rebranded as **Mark Me**.
- **Design System (`DESIGN.md`):** Botanical Sage, Deep Forest & Electric Lime editorial workspace — fixed 68px dark forest icon rail (`AppSidebar`), slim topbar with `WORKSPACE / ...` breadcrumbs and `⌘K` search pill, numbered step-by-step workflow tabs (`01`–`08`) in `ClassDetail`, and `EditorialGuidePanel` across Institutes (`01`), Classes (`02`), and all Class tabs (`00`–`08`).
- **Grading & Task Rules:** `src/lib/marksBudget.ts` enforces a 100-mark class budget across `MarksSheet` and `ClassTasks` (opt-out via `Include in Marks Sheet`), `Attendance + Behaviour <= 50` in `MarksSheet`, a 100-point behaviour system (5-level Likert scale + `-1` pt per Late attendance) with customisable `Excused = Present/Absent` per class, `Lab Assessment` + `Other` (50-char custom label) task types, and a category dropdown in `MarksSheet` sessional columns.
- **Auth & Roles:** Replaced `@supabase/supabase-js` with Firebase Google-only Sign-In (`src/lib/firebase.ts`, `src/lib/auth.ts`, `src/contexts/AuthContext.tsx`). Roles are auto-detected from email: allowlisted admin email(s) (`ADMIN_EMAILS`) → `admin` (`AdminPortalPage`), `@teacher.uol.edu.pk` → `teacher`, `@student.uol.edu.pk` → `student` (`StudentPortalPage`); all other emails are rejected.
- **Temporary / Dev-Only (REMOVE BEFORE PRODUCTION):**
  - `TEMP_DEV_DEMO` demo account login (Student / Teacher / Admin) in `src/lib/auth.ts`, `src/contexts/AuthContext.tsx`, and `src/pages/LoginPage.tsx`.
  - `TEMP_DEV_HTTPS` `@vitejs/plugin-basic-ssl` in `vite.config.ts` for local HTTPS camera testing.
  - `TEMP_DEV_DEMO` open `firestore.rules` (`if true`) on `qrJoinTokens` and `joinRequests` for demo account testing.
- **Student Enrollment & Attendance:** Manual student addition and manual attendance were replaced with single-use, 40s auto-rotating QR flows (`src/lib/qrEnrollment.ts`, `ClassStudents`, `ClassAttendance`, `JoinClassPage`) backed by Firestore (`qrJoinTokens`, `joinRequests`, `qrAttendanceTokens`, `attendanceScans`) with `localStorage` + `BroadcastChannel` fallback.
- **Pending Fixes:** Incomplete cascade deletes (`db.ts`), missing `emitDataChange` calls, incomplete `BackupRestore`, dead reminder settings, and bundle code-splitting are still pending.
