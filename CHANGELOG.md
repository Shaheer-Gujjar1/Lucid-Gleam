# Changelog

## Unreleased

### Design & UI Overhaul
- Implemented **Botanical Sage, Deep Forest & Electric Lime** editorial design system across light and dark modes (`src/index.css`, `index.html`, `tailwind.config.ts`).
- Built a fixed 68px dark forest icon rail (`src/components/layout/AppSidebar.tsx`) with lime `L` brand badge, glowing lime active nav pills, quick institute/class switcher popover, bottom `SA` badge, and theme toggle, plus a mobile slide-out drawer.
- Redesigned `AppLayout` (`src/components/layout/AppLayout.tsx`) with a slim topbar featuring uppercase `WORKSPACE / ...` breadcrumbs, pill search trigger (`⌘K`), notification dot, and `SA` profile badge.
- Transformed `InstituteList` and `ClassList` (`src/components/institutes/InstituteList.tsx`, `src/components/classes/ClassList.tsx`) into an asymmetric 2-column editorial layout with concentric-ring empty states, lime `↗` CTA buttons, and a sage `01` editorial side panel.
- Refined `Card`, `Button`, `Footer`, `ClassDetail`, and `SettingsPage` for consistent `rounded-2xl` hairline surfaces and typography.
- Reordered `ClassDetail` tabs into a numbered step-by-step teacher workflow (`Overview`, `01 Schedule`, `02 Students`, `03 Seating`, `04 Attendance`, `05 Behaviour`, `06 Tasks`, `07 Marks Sheet`, `08 Analytics`).
- Extracted `EditorialGuidePanel` (`src/components/ui/EditorialGuidePanel.tsx`) and added progressive step numbers (`01` Institutes, `02` Classes, `00`–`08` across all `ClassDetail` tabs).
- Added `DESIGN.md` documenting the Botanical Sage, Deep Forest & Electric Lime color tokens, typography scale, button/card specs, and layout shell.

### Features & Grading
- Added `Lab Assessment` task type and a 50-character custom type description box when `Other` is selected in `ClassTasks` (`src/lib/db.ts`, `src/components/classes/ClassTasks.tsx`).
- Added inline sessional max-marks editing and a combined `Attendance + Behaviour <= 50` marks cap in `MarksSheet` (`src/components/classes/MarksSheet.tsx`), plus `lab_assessments` auto-fill support.
- Enforced a shared 100-mark class budget across `MarksSheet` and `ClassTasks` (`src/lib/marksBudget.ts`) with remaining-marks feedback and opt-out via the `Include in Marks Sheet` toggle.
- Replaced free-text sessional column name input in `MarksSheet` with a category dropdown matching all task types (including `Lab Assessments` and `Other`, aggregating all `other` tasks together).
- Displayed linked subject names alongside lecture numbers (`Lecture N · Subject`) in `ClassAttendance` and `ClassBehaviour` lecture dropdowns.
- Added 100-point behaviour scoring with a 5-level Likert scale (`+2`, `+1`, `0`, `-3`, `-5`), `-1` point deduction per Late attendance (still counted as Present), and a global `Count Excused as Present` toggle in `SettingsPage` (`src/lib/marksBudget.ts`, `SettingsPage`, `MarksSheet`, `ClassDashboard`, `ClassAnalytics`, `ClassBehaviour`).
- Enabled live `dataEvents` updates so student behaviour points and Marks Sheet auto-calculated marks refresh immediately when Attendance or Behaviour changes.
- Removed redundant `Reminders` sub-tab from `SettingsPage` and visually upgraded `RemindersPage` with filter pills, exact `startOfDay` day counts, editorial layout, and `EditorialGuidePanel`.
- Removed `BulkImport` from `SettingsPage` and deleted dead files (`BulkImport.tsx`, `AssignmentReminders.tsx`, `FloatingOrbs.tsx`, `NavLink.tsx`, `App.css`, `src/integrations/supabase/`) and unused `BEHAVIOUR_VALUES` constants.
- Rebranded application name from `Lucid Gleam` to `Mark Me` (and sidebar badge `L` to `M`) across `index.html`, `AppSidebar`, `Footer`, `InstituteList`, `RemindersPage`, `DESIGN.md`, `README.md`, and `what-is-lucid-gleam.md`.
- Made enrolled class cards clickable in `StudentPortalPage` with a class detail dialog and direct **Mark Attendance (Scan QR)** actions so students can open any enrolled subject/class and scan the teacher's live 40-second attendance QR code.
- Enforced an 80-character limit and code/HTML/SQL-injection validation on behaviour comments at both UI (`ClassBehaviour`) and IndexedDB (`upsertBehaviour`) boundaries (`src/lib/marksBudget.ts`).

### Authentication & Role System
- Removed `@supabase/supabase-js` and integrated Firebase Authentication (Google-only Sign-In/Sign-Up) in `src/lib/firebase.ts`, `src/lib/auth.ts`, and `src/contexts/AuthContext.tsx`.
- Added automatic domain/email role detection: `@teacher.uol.edu.pk` → Teacher, `@student.uol.edu.pk` → Student, and allowlisted `ADMIN_EMAILS` → Admin (non-UOL/unauthorized emails are signed out immediately).
- Added `LoginPage`, `StudentPortalPage`, `AdminPortalPage`, and role-gated routing + sign-out in `App.tsx`, `AppSidebar.tsx`, and `AppLayout.tsx`.
- Updated `signInWithGoogleUOL` (`src/lib/auth.ts`) to delete unauthorized Firebase Auth user records immediately via `deleteUser` upon domain rejection.
- Added a temporary `TEMP_DEV_DEMO` Demo Account selector (`teacher` / `student` / `admin`) on `LoginPage` (`src/lib/auth.ts`, `src/contexts/AuthContext.tsx`, `src/pages/LoginPage.tsx`) for development testing.
- Removed duplicate topbar profile badge from `AppLayout` and converted the `AppSidebar` profile avatar into an interactive account popover (name, email, role, Settings link, and Sign out).
- Replaced manual student addition in `ClassStudents` with a single-use, 40-second auto-rotating QR code enrollment system (`src/lib/qrEnrollment.ts`, `JoinClassPage`) with pending join request approval/rejection.
- Added an in-app camera QR scanner (`html5-qrcode`) to `StudentPortalPage` (and removed link-paste/copy fallback for QR-only enrollment).
- Redesigned `StudentPortalPage` with concentric-ring empty state, bento class stat cards (attendance progress, behaviour points, graded tasks), and a framed QR viewfinder modal.
- Added temporary `TEMP_DEV_HTTPS` (`@vitejs/plugin-basic-ssl`) in `vite.config.ts` and automatic camera-ID fallback in `StudentPortalPage` for local HTTPS camera access.
- Added `firestore.rules` defining UOL role-based Firestore security rules for `qrJoinTokens` and `joinRequests`.
- Enabled temporary demo-account access in `firestore.rules` (`TEMP_DEV_DEMO`) and added live pending join request status to `StudentPortalPage` (`subscribeToStudentJoinRequests`).
- Upgraded `ClassStudents` Join Requests card to always show pending requests with full student details (photo/initials, name, UOL email, roll number, request time) and Accept/Reject actions, plus `BroadcastChannel` + merged local/remote sync in `qrEnrollment.ts`.
- Replaced manual attendance in `ClassAttendance` with clickable Lecture Cards and a single-use 40s Dynamic QR attendance system (`qrAttendanceTokens`, `attendanceScans`, `JoinClassPage`).
- Redesigned `StudentPortalPage` with concentric-ring empty state, bento class stat cards (attendance progress, behaviour points, graded tasks), and a framed QR viewfinder modal.
- Added temporary `TEMP_DEV_HTTPS` (`@vitejs/plugin-basic-ssl`) in `vite.config.ts` and automatic camera-ID fallback in `StudentPortalPage` for local HTTPS camera access.
- Added `firestore.rules` defining UOL role-based Firestore security rules for `qrJoinTokens` and `joinRequests`.
- Enabled temporary demo-account access in `firestore.rules` (`TEMP_DEV_DEMO`) and added live pending join request status to `StudentPortalPage` (`subscribeToStudentJoinRequests`).
- Upgraded `ClassStudents` Join Requests card to always show pending requests with full student details (photo/initials, name, UOL email, roll number, request time) and Accept/Reject actions, plus `BroadcastChannel` + merged local/remote sync in `qrEnrollment.ts`.
- Replaced manual attendance in `ClassAttendance` with clickable Lecture Cards and a single-use 40s Dynamic QR attendance system (`qrAttendanceTokens`, `attendanceScans`, `JoinClassPage`).
- Added an in-app camera QR scanner (`html5-qrcode`) to `StudentPortalPage` (and removed link-paste/copy fallback for QR-only enrollment).
- Redesigned `StudentPortalPage` with concentric-ring empty state, bento class stat cards (attendance progress, behaviour points, graded tasks), and a framed QR viewfinder modal.
- Added temporary `TEMP_DEV_HTTPS` (`@vitejs/plugin-basic-ssl`) in `vite.config.ts` and automatic camera-ID fallback in `StudentPortalPage` for local HTTPS camera access.
- Added `firestore.rules` defining UOL role-based Firestore security rules for `qrJoinTokens` and `joinRequests`.
- Enabled temporary demo-account access in `firestore.rules` (`TEMP_DEV_DEMO`) and added live pending join request status to `StudentPortalPage` (`subscribeToStudentJoinRequests`).
- Upgraded `ClassStudents` Join Requests card to always show pending requests with full student details (photo/initials, name, UOL email, roll number, request time) and Accept/Reject actions, plus `BroadcastChannel` + merged local/remote sync in `qrEnrollment.ts`.
- Replaced manual attendance in `ClassAttendance` with clickable Lecture Cards and a single-use 40s Dynamic QR attendance system (`qrAttendanceTokens`, `attendanceScans`, `JoinClassPage`).
- Redesigned `StudentPortalPage` with concentric-ring empty state, bento class stat cards (attendance progress, behaviour points, graded tasks), and a framed QR viewfinder modal.
- Added temporary `TEMP_DEV_HTTPS` (`@vitejs/plugin-basic-ssl`) in `vite.config.ts` and automatic camera-ID fallback in `StudentPortalPage` for local HTTPS camera access.
- Added `firestore.rules` defining UOL role-based Firestore security rules for `qrJoinTokens` and `joinRequests`.
- Enabled temporary demo-account access in `firestore.rules` (`TEMP_DEV_DEMO`) and added live pending join request status to `StudentPortalPage` (`subscribeToStudentJoinRequests`).
- Upgraded `ClassStudents` Join Requests card to always show pending requests with full student details (photo/initials, name, UOL email, roll number, request time) and Accept/Reject actions, plus `BroadcastChannel` + merged local/remote sync in `qrEnrollment.ts`.
- Replaced manual attendance in `ClassAttendance` with clickable Lecture Cards and a single-use 40s Dynamic QR attendance system (`qrAttendanceTokens`, `attendanceScans`, `JoinClassPage`).
- Streamlined `ClassSchedule` (`src/components/classes/ClassSchedule.tsx`, `src/lib/db.ts`) with instant/debounced auto-save, `endTime > startTime` validation, duplicate subject checks, and optional per-lecture subject assignment (`LecturePeriod.subjectId`).
