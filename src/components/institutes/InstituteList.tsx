import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Plus, Pencil, Trash2, Building2, Search, ArrowUpRight } from "lucide-react";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { toast } from "sonner";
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

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1.5">
            Your Organisation Space
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">Institutes</h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            A clear home for every school and organisation you manage.
          </p>
        </div>
        <Dialog
          open={isDialogOpen}
          onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) {
              setEditingInstitute(null);
              setFormData({ name: "", address: "" });
            }
          }}
        >
          <DialogTrigger asChild>
            <Button variant="glow" className="gap-2 px-5">
              <Plus className="h-4 w-4" />
              <span>Add Institute</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingInstitute ? "Edit Institute" : "Add New Institute"}
              </DialogTitle>
            </DialogHeader>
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

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit">
                  {editingInstitute ? "Update" : "Add"} Institute
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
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
            <Card className="flex-1 min-h-[400px] flex items-center justify-center relative overflow-hidden">
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[220px] w-[220px] rounded-full border border-border/50" />
                <div className="absolute h-[360px] w-[360px] rounded-full border border-border/35" />
              </div>
              <CardContent className="relative z-10 flex flex-col items-center justify-center py-14 px-6 text-center max-w-md">
                <div className="h-14 w-14 rounded-2xl bg-sage-panel flex items-center justify-center mb-5">
                  <Building2 className="h-6 w-6 text-foreground/80" />
                </div>
                <h3 className="text-xl font-bold text-foreground tracking-tight">
                  {institutes.length === 0 ? "Your first institute starts here." : "No matching institutes"}
                </h3>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  {institutes.length === 0
                    ? "You haven't added an institute yet. Create one to bring your schools and organisations into Lucid Gleam."
                    : "Try adjusting your search query."}
                </p>
                {institutes.length === 0 && (
                  <div className="mt-7 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/80">
                    <span className="h-px w-8 bg-border" />
                    <span>One Workspace · Many Possibilities</span>
                    <span className="h-px w-8 bg-border" />
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredInstitutes.map((institute) => (
                <Card
                  key={institute.id}
                  className="group cursor-pointer hover-lift flex flex-col justify-between"
                  onClick={() => onSelectInstitute(institute)}
                >
                  <CardContent className="p-5 flex flex-col h-full justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sage-panel text-foreground">
                        <Building2 className="h-5 w-5" />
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
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-border/60">
                      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                        {classCounts[institute.id] || 0} {(classCounts[institute.id] || 0) === 1 ? "class" : "classes"}
                      </span>
                      <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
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
          footer="Lucid Gleam · Teacher's Desk"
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
