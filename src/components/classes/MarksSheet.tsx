import { useEffect, useState, useMemo, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ProgressRing } from "@/components/ui/progress-ring";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { LoadMoreBar } from "@/components/ui/load-more-bar";
import { Plus, Settings, Trash2, Save, Calculator, FileSpreadsheet, RefreshCw, AlertCircle, Download, FileDown, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import {
  MAX_TOTAL_MARKS,
  MAX_ATTENDANCE_BEHAVIOUR_MARKS,
  MARKS_SHEET_STORAGE_KEY,
  BASE_BEHAVIOUR_POINTS,
  getExcusedAsPresent,
  calculateAttendanceRate,
  calculateStudentBehaviourPoints,
} from "@/lib/marksBudget";
import { subscribeToDataChanges } from "@/lib/dataEvents";
import {
  Student,
  Task,
  Grade,
  Attendance,
  Behaviour,
  BehaviourRating,
  getStudentsByClass,
  getTasksByClass,
  getAllGrades,
  getAttendanceByClass,
  getBehaviourByClass,
} from "@/lib/db";

interface MarksSheetProps {
  classId: string;
}

interface MarksColumn {
  id: string;
  name: string;
  maxMarks: number;
  type: "auto" | "manual";
  autoSource?: "attendance" | "behaviour" | "assignments" | "quizzes" | "presentations" | "projects" | "lab_assessments" | "other";
  weight?: number; // For percentage-based calculation
}

const SESSIONAL_SOURCE_OPTIONS: ReadonlyArray<{
  value: NonNullable<MarksColumn["autoSource"]>;
  label: string;
  taskType?: Task["type"];
}> = [
  { value: "attendance", label: "Attendance" },
  { value: "behaviour", label: "Behaviour" },
  { value: "assignments", label: "Assignments", taskType: "assignment" },
  { value: "quizzes", label: "Quizzes", taskType: "quiz" },
  { value: "presentations", label: "Presentations", taskType: "presentation" },
  { value: "projects", label: "Projects", taskType: "project" },
  { value: "lab_assessments", label: "Lab Assessments", taskType: "lab_assessment" },
  { value: "other", label: "Other", taskType: "other" },
];

function getAttendanceBehaviourTotal(columns: MarksColumn[], excludeId?: string): number {
  return columns.reduce((sum, col) => {
    if (col.id === excludeId) return sum;
    if (col.type === "auto" && (col.autoSource === "attendance" || col.autoSource === "behaviour")) {
      return sum + col.maxMarks;
    }
    return sum;
  }, 0);
}

interface SessionalConfig {
  usePercentage: boolean; // true = weighted percentages, false = fixed points
  columns: MarksColumn[];
}

interface ExamColumn {
  id: string;
  name: string;
  maxMarks: number;
}

interface MarksSheetConfig {
  id: string;
  name: string;
  sessional: SessionalConfig;
  exams: ExamColumn[];
  totalMaxMarks: number;
}

// Preset templates
const PRESET_TEMPLATES: Record<string, MarksSheetConfig> = {
  uolStandard: {
    id: "uolStandard",
    name: "UOL Standard (20 + 30 + 50)",
    sessional: {
      usePercentage: false,
      columns: [
        { id: "attendance", name: "Attendance", maxMarks: 5, type: "auto", autoSource: "attendance" },
        { id: "behaviour", name: "Behaviour", maxMarks: 5, type: "auto", autoSource: "behaviour" },
        { id: "assignments", name: "Assignments", maxMarks: 5, type: "auto", autoSource: "assignments" },
        { id: "quizzes", name: "Quizzes", maxMarks: 5, type: "auto", autoSource: "quizzes" },
      ],
    },
    exams: [
      { id: "mids", name: "Mid Term", maxMarks: 30 },
      { id: "finals", name: "Final Exam", maxMarks: 50 },
    ],
    totalMaxMarks: 100,
  },
  uolLab: {
    id: "uolLab",
    name: "UOL With Lab (20 + 20 + 10 Lab + 50)",
    sessional: {
      usePercentage: false,
      columns: [
        { id: "attendance", name: "Attendance", maxMarks: 5, type: "auto", autoSource: "attendance" },
        { id: "behaviour", name: "Behaviour", maxMarks: 5, type: "auto", autoSource: "behaviour" },
        { id: "assignments", name: "Assignments", maxMarks: 5, type: "auto", autoSource: "assignments" },
        { id: "quizzes", name: "Quizzes", maxMarks: 5, type: "auto", autoSource: "quizzes" },
        { id: "lab_assessments", name: "Lab Assessment", maxMarks: 10, type: "auto", autoSource: "lab_assessments" },
      ],
    },
    exams: [
      { id: "mids", name: "Mid Term", maxMarks: 20 },
      { id: "finals", name: "Final Exam", maxMarks: 50 },
    ],
    totalMaxMarks: 100,
  },
  semester: {
    id: "semester",
    name: "Semester System",
    sessional: {
      usePercentage: true,
      columns: [
        { id: "attendance", name: "Attendance", maxMarks: 10, type: "auto", autoSource: "attendance", weight: 10 },
        { id: "behaviour", name: "Behaviour", maxMarks: 5, type: "auto", autoSource: "behaviour", weight: 5 },
        { id: "assignments", name: "Assignments", maxMarks: 10, type: "auto", autoSource: "assignments", weight: 10 },
        { id: "quizzes", name: "Quizzes", maxMarks: 10, type: "auto", autoSource: "quizzes", weight: 10 },
        { id: "presentations", name: "Presentations", maxMarks: 5, type: "auto", autoSource: "presentations", weight: 5 },
      ],
    },
    exams: [
      { id: "mids", name: "Mid Term", maxMarks: 20 },
      { id: "finals", name: "Final Exam", maxMarks: 40 },
    ],
    totalMaxMarks: 100,
  },
  annual: {
    id: "annual",
    name: "Annual System",
    sessional: {
      usePercentage: false,
      columns: [
        { id: "attendance", name: "Attendance", maxMarks: 5, type: "auto", autoSource: "attendance" },
        { id: "behaviour", name: "Behaviour", maxMarks: 5, type: "auto", autoSource: "behaviour" },
        { id: "assignments", name: "Assignments", maxMarks: 10, type: "auto", autoSource: "assignments" },
      ],
    },
    exams: [
      { id: "first_term", name: "First Term", maxMarks: 30 },
      { id: "second_term", name: "Second Term", maxMarks: 50 },
    ],
    totalMaxMarks: 100,
  },
  continuous: {
    id: "continuous",
    name: "Continuous Assessment",
    sessional: {
      usePercentage: true,
      columns: [
        { id: "attendance", name: "Attendance", maxMarks: 15, type: "auto", autoSource: "attendance", weight: 15 },
        { id: "behaviour", name: "Behaviour", maxMarks: 10, type: "auto", autoSource: "behaviour", weight: 10 },
        { id: "assignments", name: "Assignments", maxMarks: 20, type: "auto", autoSource: "assignments", weight: 20 },
        { id: "quizzes", name: "Quizzes", maxMarks: 15, type: "auto", autoSource: "quizzes", weight: 15 },
        { id: "presentations", name: "Presentations", maxMarks: 10, type: "auto", autoSource: "presentations", weight: 10 },
        { id: "projects", name: "Projects", maxMarks: 10, type: "auto", autoSource: "projects", weight: 10 },
      ],
    },
    exams: [
      { id: "finals", name: "Final Assessment", maxMarks: 20 },
    ],
    totalMaxMarks: 100,
  },
};

const STORAGE_KEY = MARKS_SHEET_STORAGE_KEY;

export function MarksSheet({ classId }: MarksSheetProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [behaviour, setBehaviour] = useState<Behaviour[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [config, setConfig] = useState<MarksSheetConfig>(PRESET_TEMPLATES.uolStandard);
  const [manualMarks, setManualMarks] = useState<Record<string, Record<string, number>>>({});
  const [showConfigDialog, setShowConfigDialog] = useState(false);
  const [newColumnName, setNewColumnName] = useState("Assignments");
  const [newColumnMax, setNewColumnMax] = useState(10);
  const [newColumnType, setNewColumnType] = useState<"auto" | "manual">("auto");
  const [newColumnSource, setNewColumnSource] = useState<MarksColumn["autoSource"]>("assignments");
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);

  useEffect(() => {
    loadData();
    loadConfig();
    const unsubscribe = subscribeToDataChanges((event) => {
      if (event.type === "attendance" || event.type === "behaviour" || event.type === "grade" || event.type === "task") {
        loadData();
      }
    });
    return unsubscribe;
  }, [classId]);

  async function loadData() {
    const [studentsData, tasksData, gradesData, attendanceData, behaviourData] = await Promise.all([
      getStudentsByClass(classId),
      getTasksByClass(classId),
      getAllGrades(),
      getAttendanceByClass(classId),
      getBehaviourByClass(classId),
    ]);
    
    setStudents(studentsData.sort((a, b) => a.name.localeCompare(b.name)));
    setTasks(tasksData);
    setGrades(gradesData);
    setAttendance(attendanceData);
    setBehaviour(behaviourData);
    setLoading(false);
  }

  function loadConfig() {
    const saved = localStorage.getItem(`${STORAGE_KEY}-${classId}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setConfig(parsed.config);
        setManualMarks(parsed.manualMarks || {});
        return;
      } catch (e) {
        console.error("Failed to load config", e);
      }
    }
    setConfig(PRESET_TEMPLATES.uolStandard);
    setManualMarks({});
  }

  function saveConfig() {
    localStorage.setItem(`${STORAGE_KEY}-${classId}`, JSON.stringify({ config, manualMarks }));
    toast.success("Configuration saved");
  }

  const applyTemplate = (templateId: string) => {
    setConfig(PRESET_TEMPLATES[templateId]);
    setManualMarks({});
    toast.success(`Applied ${PRESET_TEMPLATES[templateId].name} template`);
  };

  // Calculate auto-filled marks for a student
  const calculateAutoMarks = useCallback((studentId: string, column: MarksColumn): number => {
    if (column.type === "manual") return 0;
    
    switch (column.autoSource) {
      case "attendance": {
        const studentAttendance = attendance.filter(a => a.studentId === studentId);
        if (studentAttendance.length === 0) return 0;
        const rate = calculateAttendanceRate(studentAttendance, getExcusedAsPresent());
        return Math.round(rate * column.maxMarks * 10) / 10;
      }
      case "behaviour": {
        const studentBehaviour = behaviour.filter(b => b.studentId === studentId);
        const studentAttendance = attendance.filter(a => a.studentId === studentId);
        const points = calculateStudentBehaviourPoints(studentBehaviour, studentAttendance);
        return Math.round((points / BASE_BEHAVIOUR_POINTS) * column.maxMarks * 10) / 10;
      }
      default: {
        const taskType = SESSIONAL_SOURCE_OPTIONS.find(o => o.value === column.autoSource)?.taskType;
        if (!taskType) return 0;
        const matchingTasks = tasks.filter(t => t.type === taskType && t.includeInMarksSheet);
        if (matchingTasks.length === 0) return 0;
        const studentGrades = grades.filter(g =>
          g.studentId === studentId &&
          matchingTasks.some(t => t.id === g.taskId)
        );
        if (studentGrades.length === 0) return 0;
        const totalMax = matchingTasks.reduce((sum, t) => sum + t.maxScore, 0);
        const totalScore = studentGrades.reduce((sum, g) => {
          const task = matchingTasks.find(t => t.id === g.taskId);
          return sum + (g.score / (task?.maxScore || 1)) * (task?.maxScore || 0);
        }, 0);
        return Math.round((totalScore / totalMax) * column.maxMarks * 10) / 10;
      }
    }
  }, [tasks, grades, attendance, behaviour]);

  // Get mark for a student and column
  const getMarkForColumn = useCallback((studentId: string, columnId: string, isExam: boolean): number => {
    if (isExam) {
      return manualMarks[studentId]?.[columnId] || 0;
    }
    
    const column = config.sessional.columns.find(c => c.id === columnId);
    if (!column) return 0;
    
    if (column.type === "auto") {
      return calculateAutoMarks(studentId, column);
    }
    
    return manualMarks[studentId]?.[columnId] || 0;
  }, [config, manualMarks, calculateAutoMarks]);

  // Calculate totals for a student
  const getStudentTotals = useCallback((studentId: string) => {
    let sessionalTotal = 0;
    let examTotal = 0;
    
    config.sessional.columns.forEach(col => {
      sessionalTotal += getMarkForColumn(studentId, col.id, false);
    });
    
    config.exams.forEach(exam => {
      examTotal += getMarkForColumn(studentId, exam.id, true);
    });
    
    return {
      sessional: Math.round(sessionalTotal * 10) / 10,
      exam: Math.round(examTotal * 10) / 10,
      total: Math.round((sessionalTotal + examTotal) * 10) / 10,
    };
  }, [config, getMarkForColumn]);

  // Update manual marks
  const updateManualMark = (studentId: string, columnId: string, value: number) => {
    setManualMarks(prev => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [columnId]: value,
      },
    }));
  };

  // Add new column
  const addColumn = (isExam: boolean) => {
    if (!newColumnName.trim()) return;
    if (newColumnMax <= 0) {
      toast.error("Max marks must be greater than 0");
      return;
    }

    const currentTotal =
      config.sessional.columns.reduce((sum, c) => sum + c.maxMarks, 0) +
      config.exams.reduce((sum, e) => sum + e.maxMarks, 0);
    if (currentTotal + newColumnMax > MAX_TOTAL_MARKS) {
      toast.error(`Total Marks Sheet cannot exceed ${MAX_TOTAL_MARKS} (remaining: ${Math.max(0, MAX_TOTAL_MARKS - currentTotal)})`);
      return;
    }

    if (!isExam && newColumnType === "auto" && (newColumnSource === "attendance" || newColumnSource === "behaviour")) {
      const currentTotalAB = getAttendanceBehaviourTotal(config.sessional.columns);
      if (currentTotalAB + newColumnMax > MAX_ATTENDANCE_BEHAVIOUR_MARKS) {
        toast.error(`Combined Attendance + Behaviour marks cannot exceed ${MAX_ATTENDANCE_BEHAVIOUR_MARKS} (remaining: ${MAX_ATTENDANCE_BEHAVIOUR_MARKS - currentTotalAB})`);
        return;
      }
    }
    
    const newId = crypto.randomUUID();
    
    if (isExam) {
      setConfig(prev => ({
        ...prev,
        exams: [...prev.exams, { id: newId, name: newColumnName, maxMarks: newColumnMax }],
      }));
    } else {
      const newColumn: MarksColumn = {
        id: newId,
        name: newColumnName,
        maxMarks: newColumnMax,
        type: newColumnType,
        autoSource: newColumnType === "auto" ? newColumnSource : undefined,
      };
      setConfig(prev => ({
        ...prev,
        sessional: {
          ...prev.sessional,
          columns: [...prev.sessional.columns, newColumn],
        },
      }));
    }
    
    if (isExam) setNewColumnName("");
    setNewColumnMax(10);
    toast.success("Column added");
  };

  // Update sessional column max marks (enforcing total <= 100 and Attendance + Behaviour <= 50)
  const updateSessionalMaxMarks = (columnId: string, nextMax: number) => {
    if (isNaN(nextMax) || nextMax < 0) return;
    const targetCol = config.sessional.columns.find(c => c.id === columnId);
    if (!targetCol) return;

    const otherTotalAll =
      config.sessional.columns.reduce((sum, c) => (c.id === columnId ? sum : sum + c.maxMarks), 0) +
      config.exams.reduce((sum, e) => sum + e.maxMarks, 0);
    if (otherTotalAll + nextMax > MAX_TOTAL_MARKS) {
      toast.error(`Total Marks Sheet cannot exceed ${MAX_TOTAL_MARKS} (remaining: ${Math.max(0, MAX_TOTAL_MARKS - otherTotalAll)})`);
      return;
    }

    if (targetCol.type === "auto" && (targetCol.autoSource === "attendance" || targetCol.autoSource === "behaviour")) {
      const otherTotal = getAttendanceBehaviourTotal(config.sessional.columns, columnId);
      if (otherTotal + nextMax > MAX_ATTENDANCE_BEHAVIOUR_MARKS) {
        toast.error(`Combined Attendance + Behaviour marks cannot exceed ${MAX_ATTENDANCE_BEHAVIOUR_MARKS}`);
        return;
      }
    }

    setConfig(prev => ({
      ...prev,
      sessional: {
        ...prev.sessional,
        columns: prev.sessional.columns.map(c => c.id === columnId ? { ...c, maxMarks: nextMax } : c),
      },
    }));
  };

  // Update exam column max marks (enforcing total <= 100)
  const updateExamMaxMarks = (examId: string, nextMax: number) => {
    if (isNaN(nextMax) || nextMax < 0) return;
    const otherTotalAll =
      config.sessional.columns.reduce((sum, c) => sum + c.maxMarks, 0) +
      config.exams.reduce((sum, e) => (e.id === examId ? sum : sum + e.maxMarks), 0);
    if (otherTotalAll + nextMax > MAX_TOTAL_MARKS) {
      toast.error(`Total Marks Sheet cannot exceed ${MAX_TOTAL_MARKS} (remaining: ${Math.max(0, MAX_TOTAL_MARKS - otherTotalAll)})`);
      return;
    }

    setConfig(prev => ({
      ...prev,
      exams: prev.exams.map(e => e.id === examId ? { ...e, maxMarks: nextMax } : e),
    }));
  };

  // Remove column
  const removeColumn = (columnId: string, isExam: boolean) => {
    if (isExam) {
      setConfig(prev => ({
        ...prev,
        exams: prev.exams.filter(e => e.id !== columnId),
      }));
    } else {
      setConfig(prev => ({
        ...prev,
        sessional: {
          ...prev.sessional,
          columns: prev.sessional.columns.filter(c => c.id !== columnId),
        },
      }));
    }
    toast.success("Column removed");
  };

  // Calculate max possible totals
  const maxSessional = config.sessional.columns.reduce((sum, c) => sum + c.maxMarks, 0);
  const maxExam = config.exams.reduce((sum, e) => sum + e.maxMarks, 0);
  const maxTotal = maxSessional + maxExam;

  const getGradeLabel = (percentage: number): { grade: string; color: string } => {
    if (percentage >= 90) return { grade: "A+", color: "text-chart-1" };
    if (percentage >= 80) return { grade: "A", color: "text-chart-1" };
    if (percentage >= 70) return { grade: "B", color: "text-chart-2" };
    if (percentage >= 60) return { grade: "C", color: "text-chart-2" };
    if (percentage >= 50) return { grade: "D", color: "text-chart-3" };
    return { grade: "F", color: "text-destructive" };
  };

  // Export to CSV/Excel
  const exportToCSV = () => {
    const headers = [
      "Roll No",
      "Student Name",
      ...config.sessional.columns.map(c => c.name),
      "Sessional Total",
      ...config.exams.map(e => e.name),
      "Total",
      "Percentage",
      "Grade"
    ];

    const rows = students.map(student => {
      const totals = getStudentTotals(student.id);
      const percentage = maxTotal > 0 ? (totals.total / maxTotal) * 100 : 0;
      const gradeInfo = getGradeLabel(percentage);

      return [
        student.rollNumber || "",
        student.name,
        ...config.sessional.columns.map(c => getMarkForColumn(student.id, c.id, false)),
        totals.sessional,
        ...config.exams.map(e => getMarkForColumn(student.id, e.id, true)),
        totals.total,
        percentage.toFixed(1) + "%",
        gradeInfo.grade
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `marks-sheet-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Marks sheet exported to CSV");
  };

  // Export summary data for dashboard
  const getMarksSummary = () => {
    if (students.length === 0) return null;
    
    const totals = students.map(s => getStudentTotals(s.id).total);
    const classAverage = totals.reduce((sum, t) => sum + t, 0) / students.length;
    const highest = Math.max(...totals);
    const lowest = Math.min(...totals);
    const passCount = students.filter(s => (getStudentTotals(s.id).total / maxTotal) * 100 >= 50).length;
    
    return {
      classAverage: classAverage.toFixed(1),
      highest,
      lowest,
      passRate: Math.round((passCount / students.length) * 100),
      maxTotal,
      studentCount: students.length
    };
  };

  if (loading) {
    return <PageSkeleton variant="list" />;
  }

  if (students.length === 0) {
    return (
      <Card className="border-dashed border-2">
        <CardContent className="flex flex-col items-center justify-center py-12">
          <FileSpreadsheet className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-lg text-muted-foreground">Add students first to create marks sheet.</p>
        </CardContent>
      </Card>
    );
  }

  const summary = getMarksSummary();

  return (
    <div className="space-y-6">
      {/* Mobile Deep Forest Marks Sheet Hero Card */}
      {summary && (
        <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/15 blur-2xl" />
          <div className="relative flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                07 · Marks Sheet
              </p>
              <h2 className="font-display text-lg font-extrabold tracking-tight mt-0.5 truncate">
                {config.name}
              </h2>
              <p className="text-xs text-sidebar-foreground/70 mt-0.5">
                Avg {summary.classAverage}/{maxTotal} · {summary.studentCount} students
              </p>
            </div>
            <ProgressRing
              value={maxTotal > 0 ? Math.round((Number(summary.classAverage) / maxTotal) * 100) : 0}
              size={68}
              strokeWidth={6}
              label="Avg"
            />
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-primary tabular-nums">{summary.passRate}%</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Pass</p>
            </div>
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-sidebar-foreground tabular-nums">{summary.highest}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Highest</p>
            </div>
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-sidebar-foreground tabular-nums">{summary.lowest}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Lowest</p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap gap-4 items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Marks Sheet
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Template: {config.name} | Total: {maxTotal} marks
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Select onValueChange={applyTemplate}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Apply Template" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="semester">Semester System</SelectItem>
              <SelectItem value="annual">Annual System</SelectItem>
              <SelectItem value="continuous">Continuous Assessment</SelectItem>
            </SelectContent>
          </Select>
          <ResponsiveDialog open={showConfigDialog} onOpenChange={setShowConfigDialog}>
            <ResponsiveDialogTrigger>
              <Button variant="outline" size="icon">
                <Settings className="h-4 w-4" />
              </Button>
            </ResponsiveDialogTrigger>
            <ResponsiveDialogContent className="sm:max-w-2xl max-h-[80vh] overflow-y-auto">
              <ResponsiveDialogHeader>
                <ResponsiveDialogTitle>Configure Marks Sheet</ResponsiveDialogTitle>
                <ResponsiveDialogDescription>
                  Add, edit, or remove columns for sessional and exam marks
                </ResponsiveDialogDescription>
              </ResponsiveDialogHeader>
              
              <Tabs defaultValue="sessional" className="mt-4">
                <TabsList className="grid w-full grid-cols-2 h-auto">
                  <TabsTrigger value="sessional" className="text-xs sm:text-sm py-2 px-2">
                    <span className="truncate">Sessional ({maxSessional} marks)</span>
                  </TabsTrigger>
                  <TabsTrigger value="exams" className="text-xs sm:text-sm py-2 px-2">
                    <span className="truncate">Exams ({maxExam} marks)</span>
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value="sessional" className="space-y-4 mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={config.sessional.usePercentage}
                        onCheckedChange={(v) => setConfig(prev => ({
                          ...prev,
                          sessional: { ...prev.sessional, usePercentage: v },
                        }))}
                      />
                      <Label className="text-sm">Use weighted percentages</Label>
                    </div>
                    <Badge variant="outline" className="text-xs font-mono tabular-nums">
                      Attendance + Behaviour: {getAttendanceBehaviourTotal(config.sessional.columns)} / {MAX_ATTENDANCE_BEHAVIOUR_MARKS}
                    </Badge>
                  </div>
                  
                  <div className="space-y-2">
                    {config.sessional.columns.map(col => (
                      <div key={col.id} className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 rounded bg-accent/50">
                        <div className="flex-1 min-w-0">
                          <span className="font-medium text-sm">{col.name}</span>
                          <Badge variant="outline" className="ml-2 text-xs">
                            {col.type === "auto" ? `Auto: ${col.autoSource}` : "Manual"}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground text-xs whitespace-nowrap">Max:</span>
                          <Input
                            type="number"
                            min={0}
                            max={col.type === "auto" && (col.autoSource === "attendance" || col.autoSource === "behaviour") ? MAX_ATTENDANCE_BEHAVIOUR_MARKS : undefined}
                            value={col.maxMarks}
                            onChange={(e) => updateSessionalMaxMarks(col.id, Number(e.target.value))}
                            className="h-8 w-20 text-xs tabular-nums"
                          />
                          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => removeColumn(col.id, false)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  
                  <div className="border-t pt-4 space-y-4">
                    <h4 className="font-medium">Add New Sessional Column</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label>Category</Label>
                        <Select
                          value={newColumnSource}
                          onValueChange={(v) => {
                            const src = v as NonNullable<MarksColumn["autoSource"]>;
                            const opt = SESSIONAL_SOURCE_OPTIONS.find(o => o.value === src);
                            setNewColumnSource(src);
                            if (opt) setNewColumnName(opt.label);
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {SESSIONAL_SOURCE_OPTIONS.map(opt => (
                              <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Max Marks</Label>
                        <Input
                          type="number"
                          value={newColumnMax}
                          onChange={(e) => setNewColumnMax(Number(e.target.value))}
                          min={1}
                        />
                      </div>
                      <div className="col-span-2">
                        <Label>Calculation Mode</Label>
                        <Select value={newColumnType} onValueChange={(v) => setNewColumnType(v as "auto" | "manual")}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Auto-fill from records/tasks</SelectItem>
                            <SelectItem value="manual">Manual entry</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button onClick={() => addColumn(false)} className="gap-2">
                      <Plus className="h-4 w-4" /> Add Column
                    </Button>
                  </div>
                </TabsContent>
                
                <TabsContent value="exams" className="space-y-4 mt-4">
                  <div className="space-y-2">
                    {config.exams.map(exam => (
                      <div key={exam.id} className="flex items-center gap-2 p-2 rounded bg-accent/50">
                        <span className="flex-1 font-medium text-sm">{exam.name}</span>
                        <span className="text-muted-foreground text-xs">Max:</span>
                        <Input
                          type="number"
                          min={0}
                          max={MAX_TOTAL_MARKS}
                          value={exam.maxMarks}
                          onChange={(e) => updateExamMaxMarks(exam.id, Number(e.target.value))}
                          className="h-8 w-20 text-xs tabular-nums"
                        />
                        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => removeColumn(exam.id, true)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-end">
                    <Badge variant="outline" className="text-xs font-mono tabular-nums">
                      Total Budget: {maxTotal} / {MAX_TOTAL_MARKS} (Remaining: {Math.max(0, MAX_TOTAL_MARKS - maxTotal)})
                    </Badge>
                  </div>
                  
                  <div className="border-t pt-4 space-y-4">
                    <h4 className="font-medium">Add New Exam Column</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label>Name</Label>
                        <Input
                          value={newColumnName}
                          onChange={(e) => setNewColumnName(e.target.value)}
                          placeholder="e.g., Mid Term"
                        />
                      </div>
                      <div>
                        <Label>Max Marks</Label>
                        <Input
                          type="number"
                          value={newColumnMax}
                          onChange={(e) => setNewColumnMax(Number(e.target.value))}
                          min={1}
                        />
                      </div>
                    </div>
                    <Button onClick={() => addColumn(true)} className="gap-2">
                      <Plus className="h-4 w-4" /> Add Exam
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
              
              <ResponsiveDialogFooter className="mt-4">
                <Button variant="outline" onClick={() => setShowConfigDialog(false)}>Cancel</Button>
                <Button onClick={() => { saveConfig(); setShowConfigDialog(false); }} className="gap-2">
                  <Save className="h-4 w-4" /> Save Configuration
                </Button>
              </ResponsiveDialogFooter>
            </ResponsiveDialogContent>
          </ResponsiveDialog>
          <Button onClick={() => loadData()} variant="outline" size="icon" title="Refresh data">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={exportToCSV} variant="outline" className="gap-2" title="Export to CSV">
            <FileDown className="h-4 w-4" />
            <span className="hidden sm:inline">Export</span>
          </Button>
          <Button onClick={saveConfig} className="gap-2">
            <Save className="h-4 w-4" />
            <span className="hidden sm:inline">Save</span>
          </Button>
        </div>
      </div>

      {/* Info Alert */}
      <div className="flex items-start gap-2 p-3 rounded-lg bg-primary/10 text-sm">
        <Calculator className="h-4 w-4 mt-0.5 shrink-0" />
        <div>
          <span className="font-medium">Auto-fill columns</span> calculate marks from your recorded data (attendance, behaviour, task grades).
          <span className="font-medium"> Manual columns</span> require you to enter marks directly in the table.
        </div>
      </div>

      {/* Mobile Expandable Student Marks Cards */}
      <div className="md:hidden space-y-2.5">
        {students.slice(0, visibleCount).map((student) => {
          const totals = getStudentTotals(student.id);
          const percentage = maxTotal > 0 ? (totals.total / maxTotal) * 100 : 0;
          const gradeInfo = getGradeLabel(percentage);
          const isExpanded = expandedStudentId === student.id;

          return (
            <Card key={student.id} className="cv-auto overflow-hidden">
              <button
                type="button"
                onClick={() => setExpandedStudentId(isExpanded ? null : student.id)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left active:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Avatar className="h-9 w-9 shrink-0">
                    <AvatarImage src={student.photo} />
                    <AvatarFallback className="text-xs font-semibold">
                      {student.name.split(" ").map((n) => n[0]).join("")}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate">{student.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Sessional: {totals.sessional}/{maxSessional}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary" className={`font-mono tabular-nums ${gradeInfo.color}`}>
                    {totals.total}/{maxTotal} · {gradeInfo.grade}
                  </Badge>
                  <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-border/70 px-4 py-3 space-y-2.5 bg-muted/20">
                  {config.sessional.columns.map((col) => {
                    const mark = getMarkForColumn(student.id, col.id, false);
                    const isAuto = col.type === "auto";
                    return (
                      <div key={col.id} className="flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">{col.name}</span>
                          <span className="text-xs text-muted-foreground ml-1.5">/{col.maxMarks}</span>
                          {isAuto && <Badge variant="outline" className="ml-2 text-[10px]">Auto</Badge>}
                        </div>
                        {isAuto ? (
                          <span className="font-mono font-semibold tabular-nums">{mark}</span>
                        ) : (
                          <Input
                            type="number"
                            value={manualMarks[student.id]?.[col.id] || ""}
                            onChange={(e) => updateManualMark(student.id, col.id, Number(e.target.value))}
                            className="w-20 h-9 text-center font-mono"
                            min={0}
                            max={col.maxMarks}
                            placeholder="0"
                          />
                        )}
                      </div>
                    );
                  })}

                  {config.exams.map((exam) => (
                    <div key={exam.id} className="flex items-center justify-between gap-3 text-sm pt-1 border-t border-border/50">
                      <div className="min-w-0">
                        <span className="font-medium text-foreground">{exam.name}</span>
                        <span className="text-xs text-muted-foreground ml-1.5">/{exam.maxMarks}</span>
                      </div>
                      <Input
                        type="number"
                        value={manualMarks[student.id]?.[exam.id] || ""}
                        onChange={(e) => updateManualMark(student.id, exam.id, Number(e.target.value))}
                        className="w-20 h-9 text-center font-mono"
                        min={0}
                        max={exam.maxMarks}
                        placeholder="0"
                      />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
        <LoadMoreBar
          visibleCount={Math.min(visibleCount, students.length)}
          totalCount={students.length}
          onShowMore={() => setVisibleCount((c) => c + 20)}
          itemLabel="students"
        />
      </div>

      {/* Desktop Marks Table */}
      <Card className="hidden md:block">
        <CardContent className="p-0">
          <ScrollArea className="w-full">
            <div className="min-w-[800px]">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="sticky left-0 bg-muted/50 z-10 w-[200px]">Student</TableHead>
                    {config.sessional.columns.map(col => (
                      <TableHead key={col.id} className="text-center min-w-[80px]">
                        <div className="flex flex-col items-center">
                          <span className="truncate max-w-[80px]">{col.name}</span>
                          <span className="text-xs text-muted-foreground">/{col.maxMarks}</span>
                          {col.type === "auto" && (
                            <Badge variant="secondary" className="text-[10px] mt-1">Auto</Badge>
                          )}
                        </div>
                      </TableHead>
                    ))}
                    <TableHead className="text-center bg-accent/50 min-w-[80px]">
                      <div className="flex flex-col items-center">
                        <span>Sessional</span>
                        <span className="text-xs text-muted-foreground">/{maxSessional}</span>
                      </div>
                    </TableHead>
                    {config.exams.map(exam => (
                      <TableHead key={exam.id} className="text-center min-w-[80px]">
                        <div className="flex flex-col items-center">
                          <span className="truncate max-w-[80px]">{exam.name}</span>
                          <span className="text-xs text-muted-foreground">/{exam.maxMarks}</span>
                        </div>
                      </TableHead>
                    ))}
                    <TableHead className="text-center bg-primary/10 min-w-[80px]">
                      <div className="flex flex-col items-center">
                        <span>Total</span>
                        <span className="text-xs text-muted-foreground">/{maxTotal}</span>
                      </div>
                    </TableHead>
                    <TableHead className="text-center bg-primary/10 min-w-[60px]">Grade</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.map((student, index) => {
                    const totals = getStudentTotals(student.id);
                    const percentage = maxTotal > 0 ? (totals.total / maxTotal) * 100 : 0;
                    const gradeInfo = getGradeLabel(percentage);
                    
                    return (
                      <TableRow key={student.id} className={index % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                        <TableCell className="sticky left-0 bg-inherit z-10">
                          <div className="flex items-center gap-2">
                            <Avatar className="h-8 w-8">
                              <AvatarImage src={student.photo} />
                              <AvatarFallback className="text-xs">
                                {student.name.split(" ").map(n => n[0]).join("")}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-medium truncate max-w-[120px]">{student.name}</span>
                          </div>
                        </TableCell>
                        {config.sessional.columns.map(col => {
                          const mark = getMarkForColumn(student.id, col.id, false);
                          const isAuto = col.type === "auto";
                          return (
                            <TableCell key={col.id} className="text-center p-1">
                              {isAuto ? (
                                <span className={mark === 0 ? "text-muted-foreground" : ""}>
                                  {mark}
                                </span>
                              ) : (
                                <Input
                                  type="number"
                                  value={manualMarks[student.id]?.[col.id] || ""}
                                  onChange={(e) => updateManualMark(student.id, col.id, Number(e.target.value))}
                                  className="w-16 h-8 text-center mx-auto"
                                  min={0}
                                  max={col.maxMarks}
                                  placeholder="0"
                                />
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-center font-medium bg-accent/30">
                          {totals.sessional}
                        </TableCell>
                        {config.exams.map(exam => (
                          <TableCell key={exam.id} className="text-center p-1">
                            <Input
                              type="number"
                              value={manualMarks[student.id]?.[exam.id] || ""}
                              onChange={(e) => updateManualMark(student.id, exam.id, Number(e.target.value))}
                              className="w-16 h-8 text-center mx-auto"
                              min={0}
                              max={exam.maxMarks}
                              placeholder="0"
                            />
                          </TableCell>
                        ))}
                        <TableCell className="text-center font-bold bg-primary/10">
                          {totals.total}
                        </TableCell>
                        <TableCell className={`text-center font-bold bg-primary/10 ${gradeInfo.color}`}>
                          {gradeInfo.grade}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        </CardContent>
      </Card>

      {/* Summary Stats */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Class Average</p>
            <p className="text-2xl font-bold">
              {students.length > 0 
                ? (students.reduce((sum, s) => sum + getStudentTotals(s.id).total, 0) / students.length).toFixed(1)
                : 0
              }
            </p>
            <p className="text-xs text-muted-foreground">out of {maxTotal}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Highest Score</p>
            <p className="text-2xl font-bold text-chart-1">
              {students.length > 0
                ? Math.max(...students.map(s => getStudentTotals(s.id).total))
                : 0
              }
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Lowest Score</p>
            <p className="text-2xl font-bold text-chart-3">
              {students.length > 0
                ? Math.min(...students.map(s => getStudentTotals(s.id).total))
                : 0
              }
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Pass Rate</p>
            <p className="text-2xl font-bold text-chart-2">
              {students.length > 0
                ? Math.round(
                    (students.filter(s => (getStudentTotals(s.id).total / maxTotal) * 100 >= 50).length / students.length) * 100
                  )
                : 0
              }%
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
