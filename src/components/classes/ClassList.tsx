import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui/responsive-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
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
import { Plus, Pencil, Trash2, BookOpen, Search, ArrowLeft, Users, ArrowUpRight, MoreVertical, ChevronRight } from "lucide-react";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { toast } from "sonner";
import { getMonogram } from "@/lib/utils";
import {
  getClassesByInstitute,
  addClass,
  updateClass,
  deleteClass,
  getStudentsByClass,
  Institute,
  Class,
} from "@/lib/db";
import { syncClassMeta } from "@/lib/taskGradeSync";
import { useAuth } from "@/contexts/AuthContext";

interface ClassListProps {
  institute: Institute;
  onBack: () => void;
  onSelectClass: (classData: Class) => void;
}

export function ClassList({ institute, onBack, onSelectClass }: ClassListProps) {
  const { profile } = useAuth();
  const [classes, setClasses] = useState<Class[]>([]);
  const [studentCounts, setStudentCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<Class | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    program: "",
    semester: "",
    section: "",
    subject: "",
  });

  const resetForm = () =>
    setFormData({ program: "", semester: "", section: "", subject: "" });

  useEffect(() => {
    loadClasses();
  }, [institute.id]);

  async function loadClasses() {
    const data = await getClassesByInstitute(institute.id);
    setClasses(data);

    // Load student counts for each class
    const counts: Record<string, number> = {};
    for (const cls of data) {
      const students = await getStudentsByClass(cls.id);
      counts[cls.id] = students.length;
    }
    setStudentCounts(counts);
    setLoading(false);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const program = formData.program.trim();
    const semester = formData.semester.trim();
    const section = formData.section.trim();
    const subject = formData.subject.trim();
    if (!program || !semester || !subject) {
      toast.error("Please enter Program, Semester, and Subject Name");
      return;
    }
    const formattedName = [program, semester, section].filter(Boolean).join(" · ");
    const teacherName = profile?.displayName?.trim() || editingClass?.teacherName;

    try {
      if (editingClass) {
        const updatedClass: Class = {
          ...editingClass,
          name: formattedName,
          program,
          semester,
          section: section || undefined,
          subject,
          teacherName,
        };
        await updateClass(updatedClass);
        syncClassMeta(updatedClass);
        toast.success("Class updated successfully");
      } else {
        const createdClass = await addClass({
          instituteId: institute.id,
          name: formattedName,
          program,
          semester,
          section: section || undefined,
          subject,
          teacherName,
        });
        syncClassMeta(createdClass);
        toast.success("Class added successfully");
      }
      setIsDialogOpen(false);
      setEditingClass(null);
      resetForm();
      loadClasses();
    } catch (error) {
      toast.error("An error occurred");
    }
  };

  const handleEdit = (e: React.MouseEvent, classData: Class) => {
    e.stopPropagation();
    setEditingClass(classData);
    setFormData({
      program: classData.program ?? classData.name,
      semester: classData.semester ?? "",
      section: classData.section ?? "",
      subject: classData.subject ?? "",
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async () => {
    if (deleteId) {
      await deleteClass(deleteId);
      toast.success("Class deleted");
      setDeleteId(null);
      loadClasses();
    }
  };

  const filteredClasses = classes.filter((c) =>
    c.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-8 w-44" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="hidden md:flex items-start gap-3">
          <Button variant="ghost" size="icon" onClick={onBack} className="mt-1 shrink-0 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
              Institute Space
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">{institute.name}</h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">Manage classes, rosters, and schedules for this institute.</p>
          </div>
        </div>
        <ResponsiveDialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) {
              setEditingClass(null);
              resetForm();
            }
          }}
        >
          <ResponsiveDialogTrigger>
            <Button variant="glow" className="hidden md:inline-flex gap-2 px-5">
              <Plus className="h-4 w-4" />
              <span>Add Class</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Button>
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent className="sm:max-w-md">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                {editingClass ? "Edit Class" : "Add New Class"}
              </ResponsiveDialogTitle>
            </ResponsiveDialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="program">Program *</Label>
                  <Input
                    id="program"
                    value={formData.program}
                    onChange={(e) => setFormData((prev) => ({ ...prev, program: e.target.value }))}
                    placeholder="e.g., BSSE"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="semester">Semester *</Label>
                  <Input
                    id="semester"
                    value={formData.semester}
                    onChange={(e) => setFormData((prev) => ({ ...prev, semester: e.target.value }))}
                    placeholder="e.g., 5th"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="section">Section (leave blank if none)</Label>
                <Input
                  id="section"
                  value={formData.section}
                  onChange={(e) => setFormData((prev) => ({ ...prev, section: e.target.value }))}
                  placeholder="e.g., A (optional)"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="subject">Subject Name *</Label>
                <Input
                  id="subject"
                  value={formData.subject}
                  onChange={(e) => setFormData((prev) => ({ ...prev, subject: e.target.value }))}
                  placeholder="e.g., Operating Systems"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 sm:flex-initial"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="flex-1 sm:flex-initial">
                  {editingClass ? "Update" : "Add"} Class
                </Button>
              </div>
            </form>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      </div>

      {/* Mobile Deep Forest Hero Summary Card */}
      <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/15 blur-2xl" />
        <div className="relative flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary truncate">
              {institute.name}
            </p>
            <h2 className="font-display text-xl font-extrabold tracking-tight mt-1">
              {classes.length} {classes.length === 1 ? "Class" : "Classes"}
            </h2>
            <p className="text-xs text-sidebar-foreground/70 mt-0.5">
              {Object.values(studentCounts).reduce((sum, n) => sum + n, 0)} enrolled students
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            className="shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 gap-1 px-3.5 h-9 text-xs font-bold shadow-[0_0_16px_hsl(var(--primary)/0.35)]"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>
        </div>
        <div className="relative mt-4 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Classes</p>
            <p className="font-mono text-base font-bold text-sidebar-foreground tabular-nums mt-0.5">{classes.length}</p>
          </div>
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Students</p>
            <p className="font-mono text-base font-bold text-primary tabular-nums mt-0.5">
              {Object.values(studentCounts).reduce((sum, n) => sum + n, 0)}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px] items-stretch">
        <div className="flex flex-col gap-4">
          {classes.length > 0 && (
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search classes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 rounded-xl bg-card border-border"
              />
            </div>
          )}

          {filteredClasses.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={classes.length === 0 ? "Your first class starts here." : "No matching classes"}
              description={
                classes.length === 0
                  ? "Create a class to start tracking students, daily attendance, tasks, and marks."
                  : "Try adjusting your search query."
              }
              action={
                classes.length === 0 ? (
                  <Button variant="glow" size="lg" className="w-full sm:w-auto gap-2" onClick={() => setIsDialogOpen(true)}>
                    <Plus className="h-4 w-4" />
                    <span>Create Class</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2">
              {filteredClasses.map((classData) => (
                <Card
                  key={classData.id}
                  className="group cursor-pointer hover-lift active:scale-[0.99] transition-all flex flex-col justify-between"
                  onClick={() => onSelectClass(classData)}
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col h-full justify-between gap-3.5 sm:gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sidebar text-primary font-mono text-sm font-extrabold shadow-xs">
                        {getMonogram(classData.subject || classData.name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-card-foreground truncate">
                          {classData.name}
                        </h3>
                        {classData.subject ? (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {classData.subject}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground/70 mt-0.5">
                            {classData.subjects?.length ? `${classData.subjects.length} subjects` : "No subject set"}
                          </p>
                        )}
                      </div>
                      <div className="sm:hidden shrink-0" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label="Class actions">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={(e) => handleEdit(e as unknown as React.MouseEvent, classData)}>
                              <Pencil className="mr-2 h-4 w-4" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setDeleteId(classData.id)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-border/60">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-[11px] font-semibold text-foreground tabular-nums">
                        <Users className="h-3.5 w-3.5 text-primary" />
                        {studentCounts[classData.id] || 0} {(studentCounts[classData.id] || 0) === 1 ? "student" : "students"}
                      </span>
                      <span className="sm:hidden inline-flex items-center gap-0.5 text-xs font-semibold text-primary">
                        Manage <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                      <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={(e) => handleEdit(e, classData)}
                          aria-label="Edit class"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(classData.id);
                          }}
                          aria-label="Delete class"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <EditorialGuidePanel
          eyebrow="Step 02 · Classes"
          number="02"
          title={classes.length === 0 ? "Organise by section or subject." : "Every class at a glance."}
          description="Each class keeps its own student roster, attendance, behaviour logs, tasks, analytics, and marks sheet."
          highlights={["Clear rosters.", "Fast daily tracking.", "Instant marks calculation."]}
          footer={institute.name}
        />
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Class?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this class and all its students, tasks, and grades.
              This action cannot be undone.
            </AlertDialogDescription>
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
