import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Pencil, Trash2, FileText, Presentation, FlaskConical, FolderKanban, MoreHorizontal, Paperclip, Eye, Calculator, Users, Microscope } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { getTasksByClass, addTask, updateTask, deleteTask, getFilesByTask, getGradesByTask, getClass, Task } from "@/lib/db";
import { MAX_TOTAL_MARKS, getNonTaskMarksSheetTotal } from "@/lib/marksBudget";
import { publishStudentNotification } from "@/lib/studentNotificationsAndBlacklist";
import { removeSyncedTask, syncTaskToStudents } from "@/lib/taskGradeSync";
import { TaskDetail } from "./TaskDetail";
import { Badge } from "@/components/ui/badge";

const taskTypes = [
  { value: "assignment", label: "Assignment", icon: FileText },
  { value: "quiz", label: "Quiz", icon: FlaskConical },
  { value: "presentation", label: "Presentation", icon: Presentation },
  { value: "project", label: "Project", icon: FolderKanban },
  { value: "lab_assessment", label: "Lab Assessment", icon: Microscope },
  { value: "other", label: "Other", icon: MoreHorizontal },
] as const;

const taskTypeColors: Record<string, string> = {
  assignment: "bg-chart-1/20 text-accent-foreground border-chart-1/30",
  quiz: "bg-chart-2/20 text-accent-foreground border-chart-2/30",
  presentation: "bg-chart-3/20 text-accent-foreground border-chart-3/30",
  project: "bg-chart-4/20 text-accent-foreground border-chart-4/30",
  lab_assessment: "bg-primary/20 text-foreground border-primary/40",
  other: "bg-muted text-muted-foreground border-border",
};

interface ClassTasksProps {
  classId: string;
  onDataChange?: () => void;
}

export function ClassTasks({ classId, onDataChange }: ClassTasksProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [fileCounts, setFileCounts] = useState<Record<string, number>>({});
  const [gradeCounts, setGradeCounts] = useState<Record<string, number>>({});
  const [studentCount, setStudentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<string>("all");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  const [formData, setFormData] = useState({
    title: "",
    type: "assignment" as Task["type"],
    customTypeLabel: "",
    description: "",
    maxScore: "100",
    dueDate: "",
    includeInMarksSheet: true,
  });

  useEffect(() => {
    loadTasks();
  }, [classId]);

  async function loadTasks() {
    const data = await getTasksByClass(classId);
    setTasks(data.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    
    const fileCnts: Record<string, number> = {};
    const gradeCnts: Record<string, number> = {};
    for (const task of data) {
      const [files, grades] = await Promise.all([
        getFilesByTask(task.id),
        getGradesByTask(task.id)
      ]);
      fileCnts[task.id] = files.length;
      gradeCnts[task.id] = grades.length;
    }
    setFileCounts(fileCnts);
    setGradeCounts(gradeCnts);
    setLoading(false);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error("Please enter a task title");
      return;
    }

    const maxScore = parseInt(formData.maxScore);
    if (isNaN(maxScore) || maxScore <= 0) {
      toast.error("Please enter a valid max score");
      return;
    }

    if (formData.includeInMarksSheet) {
      const nonTaskMarks = getNonTaskMarksSheetTotal(classId);
      const otherIncludedTasks = tasks
        .filter((t) => t.includeInMarksSheet && t.id !== editingTask?.id)
        .reduce((sum, t) => sum + t.maxScore, 0);
      const remaining = Math.max(0, MAX_TOTAL_MARKS - nonTaskMarks - otherIncludedTasks);
      if (nonTaskMarks + otherIncludedTasks + maxScore > MAX_TOTAL_MARKS) {
        toast.error(
          `Exceeds ${MAX_TOTAL_MARKS}-mark limit (remaining: ${remaining}). Reduce Max Score or turn off 'Include in Marks Sheet'.`
        );
        return;
      }
    }

    const customTypeLabel = formData.type === "other" ? formData.customTypeLabel.trim().slice(0, 50) : undefined;
    if (formData.type === "other" && !customTypeLabel) {
      toast.error("Please describe the custom task type (max 50 characters)");
      return;
    }

    try {
      if (editingTask) {
        const updatedTask = {
          ...editingTask,
          title: formData.title,
          type: formData.type,
          customTypeLabel,
          description: formData.description,
          maxScore,
          dueDate: formData.dueDate ? new Date(formData.dueDate) : undefined,
          includeInMarksSheet: formData.includeInMarksSheet,
        };
        await updateTask(updatedTask);
        syncTaskToStudents(updatedTask);
        toast.success("Task updated successfully");
      } else {
        const createdTask = await addTask({
          classId,
          title: formData.title,
          type: formData.type,
          customTypeLabel,
          description: formData.description,
          maxScore,
          dueDate: formData.dueDate ? new Date(formData.dueDate) : undefined,
          includeInMarksSheet: formData.includeInMarksSheet,
        });
        syncTaskToStudents(createdTask);
        const cls = await getClass(classId);
        const typeInfo = taskTypes.find((t) => t.value === formData.type);
        const typeLabel = customTypeLabel || typeInfo?.label || formData.type;
        publishStudentNotification({
          classId,
          className: cls?.name,
          kind: "task",
          title: `New ${typeLabel}: ${formData.title}`,
          message: `${cls?.name ? `${cls.name} · ` : ""}${formData.dueDate ? `Due ${formData.dueDate}` : `Max score: ${maxScore}`}${formData.description ? ` — ${formData.description}` : ""}`,
          dueDate: formData.dueDate || undefined,
        });
        toast.success("Task added successfully");
      }
      setIsDialogOpen(false);
      setEditingTask(null);
      setFormData({
        title: "",
        type: "assignment",
        customTypeLabel: "",
        description: "",
        maxScore: "100",
        dueDate: "",
        includeInMarksSheet: true,
      });
      loadTasks();
      onDataChange?.();
    } catch (error) {
      toast.error("An error occurred");
    }
  };

  const handleEdit = (task: Task) => {
    setEditingTask(task);
    setFormData({
      title: task.title,
      type: task.type,
      customTypeLabel: task.customTypeLabel || "",
      description: task.description || "",
      maxScore: task.maxScore.toString(),
      dueDate: task.dueDate ? new Date(task.dueDate).toISOString().split("T")[0] : "",
      includeInMarksSheet: task.includeInMarksSheet ?? true,
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async () => {
    if (deleteId) {
      await deleteTask(deleteId);
      removeSyncedTask(deleteId);
      toast.success("Task deleted");
      setDeleteId(null);
      loadTasks();
      onDataChange?.();
    }
  };

  if (selectedTask) {
    return (
      <TaskDetail
        task={selectedTask}
        classId={classId}
        onBack={() => {
          setSelectedTask(null);
          loadTasks();
        }}
        onDataChange={onDataChange}
      />
    );
  }

  const filteredTasks = filterType === "all" ? tasks : tasks.filter((t) => t.type === filterType);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Mobile Deep Forest Tasks Hero Summary Card */}
      <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/15 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              06 · Tasks &amp; Exams
            </p>
            <h2 className="font-display text-lg font-extrabold tracking-tight mt-0.5">
              {tasks.length} {tasks.length === 1 ? "Task" : "Tasks"}
            </h2>
            <p className="text-xs text-sidebar-foreground/70 mt-0.5">
              {tasks.filter((t) => t.includeInMarksSheet).length} counted in Marks Sheet
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            className="shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 gap-1 px-3.5 h-9 text-xs font-bold shadow-[0_0_16px_hsl(var(--primary)/0.35)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Task
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2 overflow-x-auto no-scrollbar snap-x pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <Button
            variant={filterType === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterType("all")}
            className="shrink-0 snap-start rounded-full sm:rounded-md"
          >
            All
          </Button>
          {taskTypes.map((type) => (
            <Button
              key={type.value}
              variant={filterType === type.value ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterType(type.value)}
              className="shrink-0 snap-start rounded-full sm:rounded-md gap-1.5 px-3"
            >
              <type.icon className="h-3.5 w-3.5 shrink-0" />
              <span className="text-xs">{type.label}</span>
            </Button>
          ))}
        </div>
        <ResponsiveDialog open={isDialogOpen} onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setEditingTask(null);
            setFormData({ title: "", type: "assignment", customTypeLabel: "", description: "", maxScore: "100", dueDate: "", includeInMarksSheet: true });
          }
        }}>
          <ResponsiveDialogTrigger>
            <Button className="hidden md:inline-flex gap-2">
              <Plus className="h-4 w-4" />
              Add Task
            </Button>
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>{editingTask ? "Edit Task" : "Add New Task"}</ResponsiveDialogTitle>
            </ResponsiveDialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title *</Label>
                <Input id="title" value={formData.title} onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))} placeholder="Enter task title" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="type">Type</Label>
                <Select value={formData.type} onValueChange={(value: Task["type"]) => setFormData((prev) => ({ ...prev, type: value, customTypeLabel: value === "other" ? prev.customTypeLabel : "" }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {taskTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        <div className="flex items-center gap-2"><type.icon className="h-4 w-4" />{type.label}</div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {formData.type === "other" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="customTypeLabel">Specify Type *</Label>
                    <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                      {formData.customTypeLabel.length}/50
                    </span>
                  </div>
                  <Input
                    id="customTypeLabel"
                    maxLength={50}
                    value={formData.customTypeLabel}
                    onChange={(e) => setFormData((prev) => ({ ...prev, customTypeLabel: e.target.value.slice(0, 50) }))}
                    placeholder="e.g., Viva, Workshop, Field Report"
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="maxScore">Max Score *</Label>
                <Input id="maxScore" type="number" min="1" value={formData.maxScore} onChange={(e) => setFormData((prev) => ({ ...prev, maxScore: e.target.value }))} placeholder="e.g., 100" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dueDate">Due Date (optional)</Label>
                <Input id="dueDate" type="date" value={formData.dueDate} onChange={(e) => setFormData((prev) => ({ ...prev, dueDate: e.target.value }))} />
              </div>
              <div className="flex items-center justify-between rounded-lg border p-3 bg-accent/30">
                <div className="space-y-0.5">
                  <Label htmlFor="includeInMarksSheet" className="flex items-center gap-2">
                    <Calculator className="h-4 w-4" />
                    Include in Marks Sheet
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {formData.includeInMarksSheet 
                      ? `Counts toward 100-mark budget (Remaining: ${Math.max(
                          0,
                          MAX_TOTAL_MARKS -
                            getNonTaskMarksSheetTotal(classId) -
                            tasks
                              .filter((t) => t.includeInMarksSheet && t.id !== editingTask?.id)
                              .reduce((sum, t) => sum + t.maxScore, 0)
                        )} marks)`
                      : "Practice/extra task - excluded from 100-mark limit"}
                  </p>
                </div>
                <Switch 
                  id="includeInMarksSheet" 
                  checked={formData.includeInMarksSheet} 
                  onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, includeInMarksSheet: checked }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description (optional)</Label>
                <Textarea id="description" value={formData.description} onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))} placeholder="Enter task description" rows={3} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>Cancel</Button>
                <Button type="submit">{editingTask ? "Update" : "Add"} Task</Button>
              </div>
            </form>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      </div>

      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={tasks.length === 0 ? "No tasks yet" : "No matching tasks"}
          description={
            tasks.length === 0
              ? "Create your first quiz, assignment, or exam to start grading students."
              : "Try switching the task type filter above."
          }
          action={
            tasks.length === 0 ? (
              <Button variant="glow" size="lg" className="w-full sm:w-auto gap-2" onClick={() => setIsDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                <span>Add Task</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTasks.map((task) => {
            const TypeIcon = taskTypes.find((t) => t.value === task.type)?.icon || FileText;
            return (
              <Card key={task.id} className={`group border-2 shadow-sm hover:shadow-lg transition-all active:scale-[0.99] cursor-pointer ${taskTypeColors[task.type]}`} onClick={() => setSelectedTask(task)}>
                <CardContent className="p-4 sm:p-6">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sidebar text-primary">
                        <TypeIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-foreground truncate">{task.title}</h3>
                        <p className="text-xs sm:text-sm text-muted-foreground truncate">
                          {task.type === "other" && task.customTypeLabel
                            ? `Other · ${task.customTypeLabel}`
                            : taskTypes.find((t) => t.value === task.type)?.label || task.type}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-background px-3 py-1 text-xs sm:text-sm font-mono font-semibold text-foreground">{task.maxScore} pts</span>
                  </div>
                  {task.description && <p className="mt-3 text-sm text-muted-foreground line-clamp-2">{task.description}</p>}
                  {task.dueDate && <p className="mt-2 text-xs text-muted-foreground">Due: {new Date(task.dueDate).toLocaleDateString()}</p>}
                  <div className="mt-4 flex items-center gap-3 flex-wrap">
                    {gradeCounts[task.id] > 0 && (
                      <Badge variant="secondary" className="gap-1">
                        <Users className="h-3 w-3" />
                        {gradeCounts[task.id]} graded
                      </Badge>
                    )}
                    {!task.includeInMarksSheet && (
                      <Badge variant="outline" className="text-xs">
                        Practice
                      </Badge>
                    )}
                    {task.includeInMarksSheet && (
                      <span title="Included in marks sheet" className="text-primary">
                        <Calculator className="h-4 w-4" />
                      </span>
                    )}
                    {fileCounts[task.id] > 0 && (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Paperclip className="h-3 w-3" />
                        {fileCounts[task.id]} files
                      </div>
                    )}
                    <div className="flex gap-2 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 ml-auto" onClick={(e) => e.stopPropagation()}>
                      <Button variant="outline" size="sm" onClick={() => setSelectedTask(task)}><Eye className="h-4 w-4" /></Button>
                      <Button variant="outline" size="sm" onClick={() => handleEdit(task)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="destructive" size="sm" onClick={() => setDeleteId(task.id)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task?</AlertDialogTitle>
            <AlertDialogDescription>This will permanently delete this task and all associated grades and files.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}