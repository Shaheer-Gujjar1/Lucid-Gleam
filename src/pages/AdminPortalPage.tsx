import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { useAuth } from "@/contexts/AuthContext";
import { getAllInstitutes, getAllClasses, getAllStudents, getAllTasks, Institute, Class } from "@/lib/db";
import { Building2, BookOpen, Users, ClipboardList, ArrowUpRight } from "lucide-react";

export default function AdminPortalPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [counts, setCounts] = useState({ students: 0, tasks: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      const [insts, cls, studs, tsks] = await Promise.all([
        getAllInstitutes(),
        getAllClasses(),
        getAllStudents(),
        getAllTasks(),
      ]);
      setInstitutes(insts);
      setClasses(cls);
      setCounts({ students: studs.length, tasks: tsks.length });
      setLoading(false);
    }
    loadStats();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="pb-4 border-b border-border">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
          Admin Console
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
          System Overview
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Signed in as {profile?.displayName} ({profile?.email})
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Institutes", value: institutes.length, icon: Building2 },
          { label: "Classes", value: classes.length, icon: BookOpen },
          { label: "Students", value: counts.students, icon: Users },
          { label: "Tasks", value: counts.tasks, icon: ClipboardList },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">{stat.label}</p>
                <p className="text-3xl font-extrabold tracking-tight mt-1 tabular-nums">{stat.value}</p>
              </div>
              <div className="h-10 w-10 rounded-xl bg-sage-panel flex items-center justify-center">
                <stat.icon className="h-5 w-5 text-foreground/80" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">All Institutes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {institutes.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No institutes created yet.</p>
            ) : (
              institutes.map((inst) => (
                <div
                  key={inst.id}
                  onClick={() => navigate(`/institute/${inst.id}`)}
                  className="group flex items-center justify-between p-3.5 rounded-xl border border-border hover:border-primary/50 hover:bg-muted/40 cursor-pointer transition-all"
                >
                  <div>
                    <p className="font-semibold text-sm text-foreground">{inst.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {classes.filter((c) => c.instituteId === inst.id).length} classes
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">Manage</Badge>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <EditorialGuidePanel
          eyebrow="Admin Access"
          number={String(institutes.length).padStart(2, "0")}
          title="Full workspace oversight."
          description="Monitor institutes, classes, student counts, and manage settings from one console."
          highlights={[
            "Role: Admin",
            `Institutes: ${institutes.length}`,
            `Total students: ${counts.students}`,
          ]}
          footer="Mark Me · Admin"
        />
      </div>
    </div>
  );
}
