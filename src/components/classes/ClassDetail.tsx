import { lazy, Suspense, useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { ArrowLeft, ChevronDown, Users, ClipboardList, Calendar, LayoutDashboard, BarChart3, Grid3X3, Settings2, Heart, FileSpreadsheet, type LucideIcon } from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Class, Institute } from "@/lib/db";
import { ClassDashboard } from "./ClassDashboard";

const ClassStudents = lazy(() => import("./ClassStudents").then((m) => ({ default: m.ClassStudents })));
const ClassTasks = lazy(() => import("./ClassTasks").then((m) => ({ default: m.ClassTasks })));
const ClassAttendance = lazy(() => import("./ClassAttendance").then((m) => ({ default: m.ClassAttendance })));
const ClassSchedule = lazy(() => import("./ClassSchedule").then((m) => ({ default: m.ClassSchedule })));
const ClassBehaviour = lazy(() => import("./ClassBehaviour").then((m) => ({ default: m.ClassBehaviour })));
const ClassAnalytics = lazy(() => import("./ClassAnalytics").then((m) => ({ default: m.ClassAnalytics })));
const SeatingChart = lazy(() => import("./SeatingChart").then((m) => ({ default: m.SeatingChart })));
const MarksSheet = lazy(() => import("./MarksSheet").then((m) => ({ default: m.MarksSheet })));
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { PageSkeleton } from "@/components/ui/page-skeleton";

interface ClassDetailProps {
  institute: Institute;
  classData: Class;
  onBack: () => void;
}

interface WorkflowTab {
  value: string;
  step?: string;
  label: string;
  icon: LucideIcon;
  guide: {
    eyebrow: string;
    number: string;
    title: string;
    description: string;
    highlights: readonly [string, string, string];
  };
}

const WORKFLOW_TABS: ReadonlyArray<WorkflowTab> = [
  {
    value: "dashboard",
    label: "Overview",
    icon: LayoutDashboard,
    guide: {
      eyebrow: "Class Summary",
      number: "00",
      title: "Your class at a glance.",
      description: "Follow the numbered tabs from 01 to 08 to set up your class, track daily progress, and generate final marks.",
      highlights: ["Setup: Schedule & Students.", "Daily: Attendance & Behaviour.", "Results: Tasks, Marks & Analytics."],
    },
  },
  {
    value: "schedule",
    step: "01",
    label: "Schedule",
    icon: Settings2,
    guide: {
      eyebrow: "Step 01 · Setup",
      number: "01",
      title: "Start with subjects and timetable.",
      description: "Define subjects, daily lecture count, and lecture timings first so Attendance and Behaviour stay organised.",
      highlights: ["Add class subjects.", "Set lecture periods.", "Keep daily tracking aligned."],
    },
  },
  {
    value: "students",
    step: "02",
    label: "Students",
    icon: Users,
    guide: {
      eyebrow: "Step 02 · Roster",
      number: "02",
      title: "Build your student roster.",
      description: "Add students individually or bulk-import via CSV with roll numbers so every record links cleanly.",
      highlights: ["Add or CSV import.", "Duplicate name protection.", "Ready for seating & grading."],
    },
  },
  {
    value: "seating",
    step: "03",
    label: "Seating",
    icon: Grid3X3,
    guide: {
      eyebrow: "Step 03 · Classroom",
      number: "03",
      title: "Arrange the seating plan.",
      description: "Configure rows and columns and place students on the visual grid for quick classroom reference.",
      highlights: ["Custom grid size.", "Drag or assign seats.", "Saved per class."],
    },
  },
  {
    value: "attendance",
    step: "04",
    label: "Attendance",
    icon: Calendar,
    guide: {
      eyebrow: "Step 04 · Daily Log",
      number: "04",
      title: "Record daily attendance.",
      description: "Mark Present, Absent, Late, or Excused per date and lecture. Attendance feeds directly into Marks Sheet.",
      highlights: ["One-click bulk mark.", "Per-lecture tracking.", "Auto-linked to Marks Sheet."],
    },
  },
  {
    value: "behaviour",
    step: "05",
    label: "Behaviour",
    icon: Heart,
    guide: {
      eyebrow: "Step 05 · Daily Log",
      number: "05",
      title: "Track classroom behaviour.",
      description: "Log ratings and notes per lecture to monitor participation, discipline, and long-term student trends.",
      highlights: ["5-level rating scale.", "Optional lecture notes.", "Feeds Analytics & Marks."],
    },
  },
  {
    value: "tasks",
    step: "06",
    label: "Tasks",
    icon: ClipboardList,
    guide: {
      eyebrow: "Step 06 · Assessments",
      number: "06",
      title: "Create and grade tasks.",
      description: "Set up assignments, quizzes, presentations, or projects with due dates, attachments, and bulk grading.",
      highlights: ["Multiple task types.", "File attachments.", "Auto-included in Marks Sheet."],
    },
  },
  {
    value: "marks",
    step: "07",
    label: "Marks Sheet",
    icon: FileSpreadsheet,
    guide: {
      eyebrow: "Step 07 · Final Grading",
      number: "07",
      title: "Compile final marks.",
      description: "Combine auto-calculated sessional columns (attendance, behaviour, tasks) with midterm and final exam scores.",
      highlights: ["Auto-filled sessionals.", "Custom exam columns.", "One-click CSV export."],
    },
  },
  {
    value: "analytics",
    step: "08",
    label: "Analytics",
    icon: BarChart3,
    guide: {
      eyebrow: "Step 08 · Insights",
      number: "08",
      title: "Review trends and reports.",
      description: "Explore class-wide performance, behaviour trends, leaderboards, and individual student breakdowns.",
      highlights: ["Class & student views.", "Time-filtered trends.", "Actionable insights."],
    },
  },
];

export function ClassDetail({ institute, classData, onBack }: ClassDetailProps) {
  const [searchParams] = useSearchParams();
  const urlTab = searchParams.get("tab");
  const urlStudentId = searchParams.get("studentId");

  const [activeTab, setActiveTab] = useState(urlTab || "dashboard");
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const handleDataChange = () => {
    setRefreshKey((prev) => prev + 1);
  };

  const activeTabObj = WORKFLOW_TABS.find((t) => t.value === activeTab) ?? WORKFLOW_TABS[0];
  const activeGuide = activeTabObj.guide;
  const ActiveIcon = activeTabObj.icon;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="hidden md:flex items-start gap-3 pb-4 border-b border-border">
        <Button variant="ghost" size="icon" onClick={onBack} className="mt-1 shrink-0 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground mb-1">
            {institute.name}
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl font-extrabold text-foreground tracking-tight">{classData.name}</h1>
            {classData.subject && (
              <Badge variant="secondary" className="text-xs font-medium">{classData.subject}</Badge>
            )}
          </div>
        </div>
      </div>

      {/* Compact Mobile Class Context Strip */}
      <div className="md:hidden flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground truncate">
            {institute.name}
          </p>
          <h1 className="text-lg font-extrabold text-foreground tracking-tight truncate">{classData.name}</h1>
        </div>
        {classData.subject && (
          <Badge variant="secondary" className="text-[11px] font-medium shrink-0">{classData.subject}</Badge>
        )}
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Sticky Mobile Section Switcher + Horizontal Quick-Jump Pills + 3x3 Grid Bottom Sheet */}
        <div className="md:hidden sticky top-[56px] z-20 -mx-4 px-4 pt-1.5 pb-2 bg-background/90 backdrop-blur-md border-b border-border/50 space-y-2">
          <button
            type="button"
            onClick={() => setSectionsOpen(true)}
            className="flex w-full min-h-[46px] items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-2 text-left shadow-2xs active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <ActiveIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {activeTabObj.step ? `Step ${activeTabObj.step}` : "Workspace"}
                </p>
                <p className="text-sm font-bold text-foreground truncate">{activeTabObj.label}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-xl bg-muted px-2.5 py-1.5 text-xs font-semibold text-foreground shrink-0">
              <span>All 9</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* 1-Tap Horizontal Quick-Jump Pill Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x pb-0.5">
            {WORKFLOW_TABS.map(({ value, step, label }) => {
              const isActive = activeTab === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setActiveTab(value)}
                  className={`snap-start shrink-0 inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-all active:scale-95 ${
                    isActive
                      ? "bg-sidebar text-primary border border-sidebar-border shadow-xs"
                      : "bg-card text-muted-foreground border border-border hover:text-foreground"
                  }`}
                >
                  {step && <span className="font-mono text-[10px] opacity-75">{step}</span>}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <Drawer open={sectionsOpen} onOpenChange={setSectionsOpen}>
            <DrawerContent className="px-4 pb-6">
              <DrawerHeader className="px-0 pt-2 pb-3 text-left">
                <DrawerTitle className="text-base font-bold">Class Sections</DrawerTitle>
              </DrawerHeader>
              <div className="grid grid-cols-3 gap-2.5">
                {WORKFLOW_TABS.map(({ value, step, label, icon: Icon }) => {
                  const isActive = activeTab === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setActiveTab(value);
                        setSectionsOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border p-3 min-h-[82px] text-center transition-all active:scale-95 ${
                        isActive
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : "border-border bg-card text-foreground hover:bg-muted/50"
                      }`}
                    >
                      <div className="relative">
                        <Icon className="h-5 w-5" />
                        {step && (
                          <span
                            className={`absolute -top-2 -right-3 font-mono text-[9px] font-bold ${
                              isActive ? "text-primary-foreground/80" : "text-muted-foreground"
                            }`}
                          >
                            {step}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold leading-tight">{label}</span>
                    </button>
                  );
                })}
              </div>
            </DrawerContent>
          </Drawer>
        </div>

        {/* Desktop Horizontal Tab Strip */}
        <ScrollArea className="hidden md:block w-full border-b border-border">
          <TabsList className="flex w-max gap-1 bg-transparent p-0 pb-2.5 h-auto">
            {WORKFLOW_TABS.map(({ value, step, label, icon: Icon }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="gap-1.5 rounded-xl px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold data-[state=active]:shadow-xs transition-all"
              >
                {step && <span className="font-mono text-[10px] opacity-70">{step}</span>}
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_290px] items-start">
          <div className="min-w-0">
            <Suspense fallback={<PageSkeleton />}>
              <TabsContent value="dashboard" className="mt-0"><ClassDashboard classId={classData.id} key={`dashboard-${refreshKey}`} /></TabsContent>
              <TabsContent value="schedule" className="mt-0"><ClassSchedule classId={classData.id} /></TabsContent>
              <TabsContent value="students" className="mt-0"><ClassStudents classId={classData.id} onDataChange={handleDataChange} /></TabsContent>
              <TabsContent value="seating" className="mt-0"><SeatingChart classId={classData.id} /></TabsContent>
              <TabsContent value="attendance" className="mt-0"><ClassAttendance classId={classData.id} /></TabsContent>
              <TabsContent value="behaviour" className="mt-0"><ClassBehaviour classId={classData.id} /></TabsContent>
              <TabsContent value="tasks" className="mt-0"><ClassTasks classId={classData.id} onDataChange={handleDataChange} /></TabsContent>
              <TabsContent value="marks" className="mt-0"><MarksSheet classId={classData.id} /></TabsContent>
              <TabsContent value="analytics" className="mt-0"><ClassAnalytics classId={classData.id} initialStudentId={urlStudentId || undefined} /></TabsContent>
            </Suspense>
          </div>

          <EditorialGuidePanel
            eyebrow={activeGuide.eyebrow}
            number={activeGuide.number}
            title={activeGuide.title}
            description={activeGuide.description}
            highlights={activeGuide.highlights}
            footer={classData.name}
          />
        </div>
      </Tabs>
    </div>
  );
}
