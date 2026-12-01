import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Scale, Database, Settings as SettingsIcon, Moon, Sun, Bell } from "lucide-react";
import { BackupRestore } from "@/components/classes/BackupRestore";
import { CustomGradingScales } from "@/components/classes/CustomGradingScales";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { getExcusedAsPresent, setExcusedAsPresent } from "@/lib/marksBudget";
export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState("general");

  // Settings state with localStorage persistence
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem("darkMode");
    return saved === "true";
  });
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

  // Apply dark mode
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("darkMode", String(darkMode));
  }, [darkMode]);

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
      <ScrollArea className="w-full border-b border-border">
        <TabsList className="flex w-max gap-1 bg-transparent p-0 pb-2.5 h-auto">
          <TabsTrigger value="general" className="gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold">
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>General</span>
          </TabsTrigger>
          <TabsTrigger value="scales" className="gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold">
            <Scale className="h-3.5 w-3.5" />
            <span>Grading Scales</span>
          </TabsTrigger>
          <TabsTrigger value="backup" className="gap-1.5 rounded-xl px-3 py-1.5 text-xs sm:text-sm text-muted-foreground hover:text-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:font-semibold">
            <Database className="h-3.5 w-3.5" />
            <span>Data Management</span>
          </TabsTrigger>
        </TabsList>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      <TabsContent value="general" className="mt-6">
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {darkMode ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
                Appearance
              </CardTitle>
              <CardDescription>Customize how the app looks</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="dark-mode" className="text-sm font-medium">Dark Mode</Label>
                  <p className="text-xs text-muted-foreground">Switch between light and dark themes</p>
                </div>
                <Switch id="dark-mode" checked={darkMode} onCheckedChange={handleDarkModeToggle} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="compact" className="text-sm font-medium">Compact View</Label>
                  <p className="text-xs text-muted-foreground">Reduce spacing for more content</p>
                </div>
                <Switch id="compact" checked={compactView} onCheckedChange={handleCompactToggle} />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-border/60">
                <div>
                  <Label htmlFor="excused-as-present" className="text-sm font-medium">Count Excused as Present</Label>
                  <p className="text-xs text-muted-foreground">
                    Applied across all classes ({excusedAsPresent ? "Excused = Present" : "Excused = Absent"})
                  </p>
                </div>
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
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5" />
                Reminder Preferences
              </CardTitle>
              <CardDescription>Choose which reminders to show</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="assignment-reminder" className="text-sm font-medium">Assignment Reminders</Label>
                  <p className="text-xs text-muted-foreground">Get notified about upcoming assignments</p>
                </div>
                <Switch id="assignment-reminder" checked={assignmentReminders} onCheckedChange={setAssignmentReminders} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="quiz-reminder" className="text-sm font-medium">Quiz Reminders</Label>
                  <p className="text-xs text-muted-foreground">Get notified about upcoming quizzes</p>
                </div>
                <Switch id="quiz-reminder" checked={quizReminders} onCheckedChange={setQuizReminders} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="presentation-reminder" className="text-sm font-medium">Presentation Reminders</Label>
                  <p className="text-xs text-muted-foreground">Get notified about upcoming presentations</p>
                </div>
                <Switch id="presentation-reminder" checked={presentationReminders} onCheckedChange={setPresentationReminders} />
              </div>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="scales" className="mt-6">
        <CustomGradingScales />
      </TabsContent>

      <TabsContent value="backup" className="mt-6">
        <BackupRestore />
      </TabsContent>
    </Tabs>
  </div>;
}