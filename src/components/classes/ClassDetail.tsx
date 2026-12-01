import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { ArrowLeft, Users, ClipboardList, Calendar, LayoutDashboard, BarChart3, Grid3X3, Settings2, Heart, FileSpreadsheet, type LucideIcon } from "lucide-react";
import { Class, Institute } from "@/lib/db";
import { ClassDashboard } from "./ClassDashboard";
import { ClassStudents } from "./ClassStudents";
import { ClassTasks } from "./ClassTasks";
import { ClassAttendance } from "./ClassAttendance";
import { ClassSchedule } from "./ClassSchedule";
import { ClassBehaviour } from "./ClassBehaviour";
import { ClassAnalytics } from "./ClassAnalytics";
import { SeatingChart } from "./SeatingChart";
import { MarksSheet } from "./MarksSheet";
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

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
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const handleDataChange = () => {
    setRefreshKey((prev) => prev + 1);
  };

  const activeGuide = WORKFLOW_TABS.find((t) => t.value === activeTab)?.guide ?? WORKFLOW_TABS[0].guide;

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 pb-4 border-b border-border">
        <Button variant="ghost" size="icon" onClick={onBack} className="mt-1 shrink-0 text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground mb-1">
            {institute.name}
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">{classData.name}</h1>
            {classData.subject && (
              <Badge variant="secondary" className="text-xs font-medium">{classData.subject}</Badge>
            )}
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <ScrollArea className="w-full border-b border-border">
          <TabsList className="flex w-max gap-1 bg-transparent p-0 pb-2.5 h-auto">
            {WORKFLOW_TABS.map(({ value, step, label, icon: Icon }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold data-[state=active]:shadow-xs transition-all"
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
            <TabsContent value="dashboard" className="mt-0"><ClassDashboard classId={classData.id} key={`dashboard-${refreshKey}`} /></TabsContent>
            <TabsContent value="schedule" className="mt-0"><ClassSchedule classId={classData.id} /></TabsContent>
            <TabsContent value="students" className="mt-0"><ClassStudents classId={classData.id} onDataChange={handleDataChange} /></TabsContent>
            <TabsContent value="seating" className="mt-0"><SeatingChart classId={classData.id} /></TabsContent>
            <TabsContent value="attendance" className="mt-0"><ClassAttendance classId={classData.id} /></TabsContent>
            <TabsContent value="behaviour" className="mt-0"><ClassBehaviour classId={classData.id} /></TabsContent>
            <TabsContent value="tasks" className="mt-0"><ClassTasks classId={classData.id} onDataChange={handleDataChange} /></TabsContent>
            <TabsContent value="marks" className="mt-0"><MarksSheet classId={classData.id} /></TabsContent>
            <TabsContent value="analytics" className="mt-0"><ClassAnalytics classId={classData.id} initialStudentId={urlStudentId || undefined} /></TabsContent>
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
