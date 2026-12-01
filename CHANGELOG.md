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
