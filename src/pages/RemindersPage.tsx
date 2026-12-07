import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EditorialGuidePanel } from "@/components/ui/EditorialGuidePanel";
import { getAllTasks, getAllClasses, Task } from "@/lib/db";
import { differenceInDays, isPast, isToday, isTomorrow, startOfDay, format } from "date-fns";
import { AlertTriangle, Bell, Clock, Calendar, ArrowLeft, ArrowUpRight } from "lucide-react";

interface ReminderWithClass extends Task {
  className: string;
  instituteId: string;
  status: "overdue" | "today" | "tomorrow" | "upcoming" | "later";
  daysUntil: number;
}

export default function RemindersPage() {
  const navigate = useNavigate();
  const [reminders, setReminders] = useState<ReminderWithClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "overdue" | "today" | "upcoming">("all");

  useEffect(() => {
    const loadReminders = async () => {
      const [tasks, classes] = await Promise.all([getAllTasks(), getAllClasses()]);

      const classMap = new Map(classes.map((c) => [c.id, c]));
      const todayStart = startOfDay(new Date());

      const remindersWithStatus: ReminderWithClass[] = tasks
        .filter((task) => task.dueDate)
        .map((task) => {
          const dueDate = new Date(task.dueDate!);
          const daysUntil = differenceInDays(startOfDay(dueDate), todayStart);
          const cls = classMap.get(task.classId);

          let status: ReminderWithClass["status"];
          if (isPast(dueDate) && !isToday(dueDate)) {
            status = "overdue";
          } else if (isToday(dueDate)) {
            status = "today";
          } else if (isTomorrow(dueDate)) {
            status = "tomorrow";
          } else if (daysUntil <= 7) {
            status = "upcoming";
          } else {
            status = "later";
          }

          return {
            ...task,
            className: cls?.name || "Unknown Class",
            instituteId: cls?.instituteId || "",
            status,
            daysUntil,
          };
        })
        .sort((a, b) => {
          const order = { overdue: 0, today: 1, tomorrow: 2, upcoming: 3, later: 4 };
          if (order[a.status] !== order[b.status]) {
            return order[a.status] - order[b.status];
          }
          return a.daysUntil - b.daysUntil;
        });

      setReminders(remindersWithStatus);
      setLoading(false);
    };

    loadReminders();
  }, []);

  const getStatusIcon = (status: ReminderWithClass["status"]) => {
    switch (status) {
      case "overdue":
        return <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />;
      case "today":
        return <Bell className="h-4 w-4 text-chart-4 shrink-0" />;
      case "tomorrow":
        return <Clock className="h-4 w-4 text-chart-3 shrink-0" />;
      default:
        return <Calendar className="h-4 w-4 text-chart-1 shrink-0" />;
    }
  };

  const getStatusBadge = (status: ReminderWithClass["status"], daysUntil: number) => {
    switch (status) {
      case "overdue":
        return <Badge variant="destructive">Overdue by {Math.abs(daysUntil)}d</Badge>;
      case "today":
        return <Badge className="bg-primary text-primary-foreground">Due Today</Badge>;
      case "tomorrow":
        return <Badge variant="secondary">Due Tomorrow</Badge>;
      default:
        return <Badge variant="outline">In {daysUntil}d</Badge>;
    }
  };

  const handleReminderClick = (reminder: ReminderWithClass) => {
    navigate(`/institute/${reminder.instituteId}/class/${reminder.classId}?tab=tasks&taskId=${reminder.id}`);
  };

  const overdueReminders = reminders.filter((r) => r.status === "overdue");
  const todayReminders = reminders.filter((r) => r.status === "today");
  const upcomingReminders = reminders.filter(
    (r) => r.status === "tomorrow" || r.status === "upcoming" || r.status === "later"
  );

  const visibleSections = [
    ...(filter === "all" || filter === "overdue"
      ? [{ key: "overdue", title: "Overdue", items: overdueReminders, danger: true }]
      : []),
    ...(filter === "all" || filter === "today"
      ? [{ key: "today", title: "Due Today", items: todayReminders, danger: false }]
      : []),
    ...(filter === "all" || filter === "upcoming"
      ? [{ key: "upcoming", title: "Upcoming", items: upcomingReminders, danger: false }]
      : []),
  ].filter((s) => s.items.length > 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-8">
      {/* Mobile Deep Forest Deadlines Hero Summary Card */}
      <div className="md:hidden relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
        <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/15 blur-2xl" />
        <div className="relative">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
            Deadlines &amp; Alerts
          </p>
          <h1 className="font-display text-xl font-extrabold tracking-tight mt-0.5">
            {reminders.length} Active {reminders.length === 1 ? "Reminder" : "Reminders"}
          </h1>
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-destructive tabular-nums">{overdueReminders.length}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Overdue</p>
            </div>
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-primary tabular-nums">{todayReminders.length}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Today</p>
            </div>
            <div className="rounded-2xl bg-sidebar-accent/70 border border-sidebar-border px-2.5 py-2 text-center">
              <p className="font-mono text-sm font-bold text-sidebar-foreground tabular-nums">{upcomingReminders.length}</p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">Upcoming</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 sm:pb-4 border-b border-border">
        <div className="hidden md:flex items-start gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate(-1)}
            className="hidden md:inline-flex mt-1 shrink-0 text-muted-foreground hover:text-foreground"
            aria-label="Go back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground mb-1">
              Deadlines &amp; Alerts
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-foreground tracking-tight">Reminders</h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Track upcoming quizzes, assignments, and project deadlines across all classes.
            </p>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
          {(
            [
              { id: "all", label: `All (${reminders.length})` },
              { id: "overdue", label: `Overdue (${overdueReminders.length})` },
              { id: "today", label: `Today (${todayReminders.length})` },
              { id: "upcoming", label: `Upcoming (${upcomingReminders.length})` },
            ] as const
          ).map((f) => (
            <Button
              key={f.id}
              variant={filter === f.id ? "default" : "outline"}
              size="sm"
              onClick={() => setFilter(f.id)}
              className="text-xs tabular-nums shrink-0"
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px] items-start">
        <div>
          {visibleSections.length === 0 ? (
            <Card className="min-h-[380px] flex items-center justify-center relative overflow-hidden">
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[200px] w-[200px] rounded-full border border-border/50" />
                <div className="absolute h-[330px] w-[330px] rounded-full border border-border/35" />
              </div>
              <CardContent className="relative z-10 flex flex-col items-center justify-center py-14 px-6 text-center max-w-md">
                <div className="h-14 w-14 rounded-2xl bg-sage-panel flex items-center justify-center mb-5">
                  <Bell className="h-6 w-6 text-foreground/80" />
                </div>
                <h3 className="text-xl font-bold text-foreground tracking-tight">All caught up.</h3>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  {reminders.length === 0
                    ? "No tasks have due dates yet. Add a due date when creating a task to see it here."
                    : "No reminders match the selected filter."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-5">
              {visibleSections.map((section) => (
                <Card key={section.key} className={section.danger ? "border-destructive/40" : ""}>
                  <CardHeader className="pb-3">
                    <CardTitle
                      className={`flex items-center justify-between text-base ${
                        section.danger ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      <span>{section.title}</span>
                      <Badge variant="outline" className="font-mono text-xs tabular-nums">
                        {section.items.length}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {section.items.map((reminder) => (
                      <div
                        key={reminder.id}
                        onClick={() => handleReminderClick(reminder)}
                        className="group flex items-center gap-3.5 p-3.5 rounded-xl border border-border bg-background/50 hover:border-primary/50 hover:bg-muted/40 cursor-pointer transition-all"
                      >
                        <div className="h-9 w-9 rounded-lg bg-sage-panel flex items-center justify-center shrink-0">
                          {getStatusIcon(reminder.status)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-foreground truncate">{reminder.title}</p>
                          <p className="text-xs text-muted-foreground capitalize truncate">
                            {reminder.type.replace("_", " ")} · {reminder.className}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            {getStatusBadge(reminder.status, reminder.daysUntil)}
                            <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                              {format(new Date(reminder.dueDate!), "MMM d, yyyy")}
                            </p>
                          </div>
                          <ArrowUpRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <EditorialGuidePanel
          eyebrow="Deadline Overview"
          number={String(reminders.length).padStart(2, "0")}
          title={overdueReminders.length > 0 ? "Action needed on overdue tasks." : "Schedule looks clear."}
          description="Click any reminder card to jump directly to that class and task."
          highlights={[
            `Overdue: ${overdueReminders.length}`,
            `Due today: ${todayReminders.length}`,
            `Upcoming: ${upcomingReminders.length}`,
          ]}
          footer="Mark Me · Reminders"
        />
      </div>
    </div>
  );
}
