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
import { Plus, Pencil, Trash2, Building2, Search, ArrowUpRight, MoreVertical, ChevronRight } from "lucide-react";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { toast } from "sonner";
import { getMonogram } from "@/lib/utils";
import {
  getAllInstitutes,
  addInstitute,
  updateInstitute,
  deleteInstitute,
  getClassesByInstitute,
  Institute,
} from "@/lib/db";

interface InstituteListProps {
  onSelectInstitute: (institute: Institute) => void;
}

export function InstituteList({ onSelectInstitute }: InstituteListProps) {
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [classCounts, setClassCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingInstitute, setEditingInstitute] = useState<Institute | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    address: "",
  });

  useEffect(() => {
    loadInstitutes();
  }, []);

  async function loadInstitutes() {
    const data = await getAllInstitutes();
    setInstitutes(data);

    // Load class counts for each institute
    const counts: Record<string, number> = {};
    for (const inst of data) {
      const classes = await getClassesByInstitute(inst.id);
      counts[inst.id] = classes.length;
    }
    setClassCounts(counts);
    setLoading(false);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Please enter an institute name");
      return;
    }

    try {
      if (editingInstitute) {
        await updateInstitute({
          ...editingInstitute,
          name: formData.name,
          address: formData.address,
        });
        toast.success("Institute updated successfully");
      } else {
        await addInstitute({
          name: formData.name,
          address: formData.address,
        });
        toast.success("Institute added successfully");
      }
      setIsDialogOpen(false);
      setEditingInstitute(null);
      setFormData({ name: "", address: "" });
      loadInstitutes();
    } catch (error) {
      toast.error("An error occurred");
    }
  };

  const handleEdit = (e: React.MouseEvent, institute: Institute) => {
    e.stopPropagation();
    setEditingInstitute(institute);
    setFormData({
      name: institute.name,
      address: institute.address || "",
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async () => {
    if (deleteId) {
      await deleteInstitute(deleteId);
      toast.success("Institute deleted");
      setDeleteId(null);
      loadInstitutes();
    }
  };

  const filteredInstitutes = institutes.filter((i) =>
    i.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalClasses = Object.values(classCounts).reduce((sum, count) => sum + count, 0);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-3 w-32" />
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
        <div className="hidden md:block">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
            Your Organisation Space
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">Institutes</h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            A clear home for every school and organisation you manage.
          </p>
        </div>
        <ResponsiveDialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) {
              setEditingInstitute(null);
              setFormData({ name: "", address: "" });
            }
          }}
        >
          <ResponsiveDialogTrigger>
            <Button variant="glow" className="hidden md:inline-flex gap-2 px-5">
              <Plus className="h-4 w-4" />
              <span>Add Institute</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Button>
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent className="sm:max-w-md">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>
                {editingInstitute ? "Edit Institute" : "Add New Institute"}
              </ResponsiveDialogTitle>
            </ResponsiveDialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="Enter institute name"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="address">Address (optional)</Label>
                <Input
                  id="address"
                  value={formData.address}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, address: e.target.value }))
                  }
                  placeholder="Enter address"
                />
              </div>

              <div className="flex gap-2 justify-end pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 sm:flex-initial"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="flex-1 sm:flex-initial">
                  {editingInstitute ? "Update" : "Add"} Institute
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
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              Teacher Workspace
            </p>
            <h2 className="font-display text-xl font-extrabold tracking-tight mt-1">
              {institutes.length} {institutes.length === 1 ? "Institute" : "Institutes"}
            </h2>
            <p className="text-xs text-sidebar-foreground/70 mt-0.5">
              {totalClasses} total {totalClasses === 1 ? "class" : "classes"} managed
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
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Institutes</p>
            <p className="font-mono text-base font-bold text-sidebar-foreground tabular-nums mt-0.5">{institutes.length}</p>
          </div>
          <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Classes</p>
            <p className="font-mono text-base font-bold text-primary tabular-nums mt-0.5">{totalClasses}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px] items-stretch">
        <div className="flex flex-col gap-4">
          {institutes.length > 0 && (
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search institutes..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 rounded-xl bg-card border-border"
              />
            </div>
          )}

          {filteredInstitutes.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={institutes.length === 0 ? "Your first institute starts here." : "No matching institutes"}
              description={
                institutes.length === 0
                  ? "Create an institute to bring your schools and organisations into Mark Me."
                  : "Try adjusting your search query."
              }
              action={
                institutes.length === 0 ? (
                  <Button variant="glow" size="lg" className="w-full sm:w-auto gap-2" onClick={() => setIsDialogOpen(true)}>
                    <Plus className="h-4 w-4" />
                    <span>Add Institute</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2">
              {filteredInstitutes.map((institute) => (
                <Card
                  key={institute.id}
                  className="group cursor-pointer hover-lift active:scale-[0.99] transition-all flex flex-col justify-between"
                  onClick={() => onSelectInstitute(institute)}
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col h-full justify-between gap-3.5 sm:gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sidebar text-primary font-mono text-sm font-extrabold shadow-xs">
                        {getMonogram(institute.name)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-card-foreground truncate">
                          {institute.name}
                        </h3>
                        {institute.address ? (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {institute.address}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground/70 mt-0.5">No address added</p>
                        )}
                      </div>
                      <div className="sm:hidden shrink-0" onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label="Institute actions">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={(e) => handleEdit(e as unknown as React.MouseEvent, institute)}>
                              <Pencil className="mr-2 h-4 w-4" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setDeleteId(institute.id)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-border/60">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-[11px] font-semibold text-foreground tabular-nums">
                        {classCounts[institute.id] || 0} {(classCounts[institute.id] || 0) === 1 ? "class" : "classes"}
                      </span>
                      <span className="sm:hidden inline-flex items-center gap-0.5 text-xs font-semibold text-primary">
                        Open <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                      <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          onClick={(e) => handleEdit(e, institute)}
                          aria-label="Edit institute"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteId(institute.id);
                          }}
                          aria-label="Delete institute"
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
          eyebrow="Step 01 · Workspace"
          number="01"
          title={institutes.length === 0 ? "Everything begins with one institute." : "All organisations in one view."}
          description="Add a school or organisation and manage its classes, students, attendance, and grades from a single, focused workspace."
          highlights={["Thoughtful by design.", "Simple to navigate.", "Ready to grow with you."]}
          footer="Mark Me · Teacher's Desk"
        />
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Institute?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this institute and all its classes, students, tasks, and grades.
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
