import { useState, useEffect } from "react";
import { useDarkMode } from "@/hooks/useDarkMode";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Scale, Settings as SettingsIcon, Moon, Sun, Bell, Layers, CheckCircle2, Clock, Minus, Plus, LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { UserAvatar } from "@/components/ui/user-avatar";
import { Badge } from "@/components/ui/badge";
import { CustomGradingScales } from "@/components/classes/CustomGradingScales";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import {
  getExcusedAsPresent,
  setExcusedAsPresent,
  getLateThresholdPercent,
  setLateThresholdPercent,
} from "@/lib/marksBudget";
export default function SettingsPage() {
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const isStudent = profile?.role === "student";
  const [activeTab, setActiveTab] = useState("general");

  // Settings state with localStorage persistence
  const { isDark: darkMode, setDarkMode } = useDarkMode();
  const [compactView, setCompactView] = useState(() => {
    const saved = localStorage.getItem("compactView");
    return saved === "true";
  });
  const [assignmentReminders, setAssignmentReminders] = useState(() => {
    const saved = localStorage.getItem("assignmentReminders");
    return saved !== "false"; // default true
  });
  const [quizReminders, setQuizReminders] = useState(() => {
    const saved = localStorage.getItem("quizReminders");
    return saved !== "false"; // default true
  });
  const [presentationReminders, setPresentationReminders] = useState(() => {
    const saved = localStorage.getItem("presentationReminders");
    return saved !== "false"; // default true
  });
  const [excusedAsPresent, setExcusedAsPresentState] = useState(() => getExcusedAsPresent());
  const [lateThresholdPercent, setLateThresholdState] = useState(() => getLateThresholdPercent());

  // Apply compact view
  useEffect(() => {
    if (compactView) {
      document.documentElement.classList.add("compact");
    } else {
      document.documentElement.classList.remove("compact");
    }
    localStorage.setItem("compactView", String(compactView));
  }, [compactView]);

  // Save reminder preferences
  useEffect(() => {
    localStorage.setItem("assignmentReminders", String(assignmentReminders));
  }, [assignmentReminders]);
  useEffect(() => {
    localStorage.setItem("quizReminders", String(quizReminders));
  }, [quizReminders]);
  useEffect(() => {
    localStorage.setItem("presentationReminders", String(presentationReminders));
  }, [presentationReminders]);
  const handleDarkModeToggle = (checked: boolean) => {
    setDarkMode(checked);
    toast.success(checked ? "Dark mode enabled" : "Light mode enabled");
  };
  const handleCompactToggle = (checked: boolean) => {
    setCompactView(checked);
    toast.success(checked ? "Compact view enabled" : "Standard view enabled");
  };
  if (isStudent) {
    return (
      <div className="space-y-6">
        <div className="hidden md:flex items-center gap-3">
          <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center text-primary-foreground shadow-lg">
            <SettingsIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-foreground tracking-tight">Student Settings</h1>
            <p className="text-muted-foreground text-sm">Manage your appearance, alerts, and account</p>
          </div>
        </div>

        {/* Student Account Card */}
        <div className="relative overflow-hidden rounded-[24px] bg-sidebar text-sidebar-foreground p-5 border border-sidebar-border shadow-lg">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/15 blur-2xl" />
          <div className="relative flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3.5 min-w-0">
              <UserAvatar
                photoURL={profile?.photoURL}
                name={profile?.displayName}
                email={profile?.email}
                className="h-12 w-12 ring-2 ring-primary/40"
                textClassName="text-base"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-display text-base font-extrabold tracking-tight truncate">
                    {profile?.displayName}
                  </p>
                  <Badge className="bg-primary text-primary-foreground text-[10px] uppercase tracking-wider">
                    Student
                  </Badge>
                </div>
                <p className="text-xs text-sidebar-foreground/75 truncate">{profile?.email}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await signOut();
                navigate("/login", { replace: true });
              }}
              className="gap-1.5 rounded-full bg-sidebar-accent border-sidebar-border text-sidebar-foreground hover:text-destructive"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                {darkMode ? <Moon className="h-5 w-5 text-primary" /> : <Sun className="h-5 w-5 text-primary" />}
                Appearance
              </CardTitle>
              <CardDescription>Customize display theme and density</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 pt-1">
              <ListRow
                leading={darkMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                title="Dark Mode"
                description="Switch between light and dark themes"
                onClick={() => handleDarkModeToggle(!darkMode)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="student-dark-mode" checked={darkMode} onCheckedChange={handleDarkModeToggle} />
                  </div>
                }
              />
              <ListRow
                leading={<Layers className="h-4 w-4" />}
                title="Compact View"
                description="Reduce spacing for denser layouts"
                onClick={() => handleCompactToggle(!compactView)}
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="student-compact" checked={compactView} onCheckedChange={handleCompactToggle} />
                  </div>
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Bell className="h-5 w-5 text-primary" />
                Notification Preferences
              </CardTitle>
              <CardDescription>Choose which class reminders to show</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 pt-1">
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Assignment Alerts"
                description="Get notified about upcoming assignments"
                onClick={() => setAssignmentReminders(!assignmentReminders)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="student-assignment-reminder" checked={assignmentReminders} onCheckedChange={setAssignmentReminders} />
                  </div>
                }
              />
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Quiz Alerts"
                description="Get notified about upcoming quizzes"
                onClick={() => setQuizReminders(!quizReminders)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="student-quiz-reminder" checked={quizReminders} onCheckedChange={setQuizReminders} />
                  </div>
                }
              />
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Presentation Alerts"
                description="Get notified about upcoming presentations"
                onClick={() => setPresentationReminders(!presentationReminders)}
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="student-presentation-reminder" checked={presentationReminders} onCheckedChange={setPresentationReminders} />
                  </div>
                }
              />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return <div className="space-y-6">
    <div className="flex items-center gap-3">
      <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center text-primary-foreground shadow-lg">
        <SettingsIcon className="h-6 w-6" />
      </div>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm">Configure your application preferences</p>
      </div>
    </div>

    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      {/* Mobile Segmented Sub-tabs / Desktop Horizontal Strip */}
      <TabsList className="grid grid-cols-2 w-full h-auto p-1 rounded-xl bg-muted/80 md:hidden">
        <TabsTrigger value="general" className="gap-1.5 rounded-lg text-xs">
          <SettingsIcon className="h-3.5 w-3.5" />
          <span>General</span>
        </TabsTrigger>
        <TabsTrigger value="scales" className="gap-1.5 rounded-lg text-xs">
          <Scale className="h-3.5 w-3.5" />
          <span>Scales</span>
        </TabsTrigger>
      </TabsList>

      <ScrollArea className="hidden md:block w-full border-b border-border">
        <TabsList className="flex w-max gap-1 bg-transparent p-0 pb-2.5 h-auto">
          <TabsTrigger value="general" className="gap-1.5 rounded-xl px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold">
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>General</span>
          </TabsTrigger>
          <TabsTrigger value="scales" className="gap-1.5 rounded-xl px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold">
            <Scale className="h-3.5 w-3.5" />
            <span>Grading Scales</span>
          </TabsTrigger>
        </TabsList>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      <TabsContent value="general" className="mt-4 sm:mt-6">
        <div className="grid gap-4 sm:gap-6 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                {darkMode ? <Moon className="h-5 w-5 text-primary" /> : <Sun className="h-5 w-5 text-primary" />}
                Appearance &amp; Attendance
              </CardTitle>
              <CardDescription>Customize display and attendance rules</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 pt-1">
              <ListRow
                leading={darkMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                title="Dark Mode"
                description="Switch between light and dark themes"
                onClick={() => handleDarkModeToggle(!darkMode)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="dark-mode" checked={darkMode} onCheckedChange={handleDarkModeToggle} />
                  </div>
                }
              />
              <ListRow
                leading={<Layers className="h-4 w-4" />}
                title="Compact View"
                description="Reduce spacing for denser layouts"
                onClick={() => handleCompactToggle(!compactView)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="compact" checked={compactView} onCheckedChange={handleCompactToggle} />
                  </div>
                }
              />
              <ListRow
                leading={<CheckCircle2 className="h-4 w-4" />}
                title="Count Excused as Present"
                description={`Applied globally (${excusedAsPresent ? "Excused = Present" : "Excused = Absent"})`}
                onClick={() => {
                  const next = !excusedAsPresent;
                  setExcusedAsPresentState(next);
                  setExcusedAsPresent(next);
                  toast.success(next ? "Excused now counts as Present across all classes" : "Excused now counts as Absent across all classes");
                }}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch
                      id="excused-as-present"
                      checked={excusedAsPresent}
                      onCheckedChange={(checked) => {
                        setExcusedAsPresentState(checked);
                        setExcusedAsPresent(checked);
                        toast.success(checked ? "Excused now counts as Present across all classes" : "Excused now counts as Absent across all classes");
                      }}
                    />
                  </div>
                }
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-2.5 px-1">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-foreground/80">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">Late Attendance Threshold (%)</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Mark Late (-1 behaviour pt) after {lateThresholdPercent}% of lecture time.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 md:h-9 md:w-9"
                    onClick={() => {
                      const val = Math.max(0, lateThresholdPercent - 5);
                      setLateThresholdState(val);
                      setLateThresholdPercent(val);
                    }}
                    aria-label="Decrease threshold"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <Input
                    id="late-threshold"
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={lateThresholdPercent}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setLateThresholdState(val);
                      setLateThresholdPercent(val);
                    }}
                    className="w-16 h-10 md:h-9 font-mono text-center px-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-10 w-10 md:h-9 md:w-9"
                    onClick={() => {
                      const val = Math.min(100, lateThresholdPercent + 5);
                      setLateThresholdState(val);
                      setLateThresholdPercent(val);
                    }}
                    aria-label="Increase threshold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Bell className="h-5 w-5 text-primary" />
                Reminder Preferences
              </CardTitle>
              <CardDescription>Choose which reminders to show</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 pt-1">
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Assignment Reminders"
                description="Get notified about upcoming assignments"
                onClick={() => setAssignmentReminders(!assignmentReminders)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="assignment-reminder" checked={assignmentReminders} onCheckedChange={setAssignmentReminders} />
                  </div>
                }
              />
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Quiz Reminders"
                description="Get notified about upcoming quizzes"
                onClick={() => setQuizReminders(!quizReminders)}
                divider
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="quiz-reminder" checked={quizReminders} onCheckedChange={setQuizReminders} />
                  </div>
                }
              />
              <ListRow
                leading={<Bell className="h-4 w-4" />}
                title="Presentation Reminders"
                description="Get notified about upcoming presentations"
                onClick={() => setPresentationReminders(!presentationReminders)}
                trailing={
                  <div onClick={(e) => e.stopPropagation()}>
                    <Switch id="presentation-reminder" checked={presentationReminders} onCheckedChange={setPresentationReminders} />
                  </div>
                }
              />
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="scales" className="mt-6">
        <CustomGradingScales />
      </TabsContent>
    </Tabs>
  </div>;
}