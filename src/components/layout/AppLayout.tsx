import { AppSidebar } from "./AppSidebar";
import { Footer } from "./Footer";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { GraduationCap, Bell, Search, User, AlertTriangle, Clock, Calendar, CheckCheck, Menu, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useState, useEffect, useRef } from "react";
import { getAllClasses, getAllStudents, getAllTasks, Class, Student } from "@/lib/db";
import { subscribeToDataChanges } from "@/lib/dataEvents";
import { differenceInDays, isPast, isToday, isTomorrow } from "date-fns";
import { getDismissedNotifications, dismissAllNotifications, dismissNotification } from "@/lib/notificationStore";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeToStudentJoinRequests } from "@/lib/qrEnrollment";
import {
  StudentNotification,
  subscribeToStudentNotifications,
} from "@/lib/studentNotificationsAndBlacklist";

interface NotificationItem {
  id: string;
  classId: string;
  title: string;
  description: string;
  time: string;
  type: "overdue" | "today" | "tomorrow" | "upcoming" | "warning" | "blacklist" | "task" | "kicked";
  isRead: boolean;
}

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [classes, setClasses] = useState<Class[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [studentNotifs, setStudentNotifs] = useState<StudentNotification[]>([]);
  const [enrolledClassIds, setEnrolledClassIds] = useState<string[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [notifPopoverOpen, setNotifPopoverOpen] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState<NotificationItem | null>(null);
  const sessionStartedAtRef = useRef<number>(Date.now());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains("dark"));

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("darkMode", String(next));
  };

  useEffect(() => {
    setDismissedIds(getDismissedNotifications());
    loadData();

    const unsubscribe = subscribeToDataChanges((event) => {
      if (event.type === "task" || event.type === "class") {
        loadData();
      }
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (profile?.role !== "student" || !profile.email) {
      setStudentNotifs([]);
      return;
    }
    const emailLower = profile.email.toLowerCase();
    const dbClassIds = students
      .filter(
        (s) =>
          s.email?.toLowerCase() === emailLower ||
          s.name.toLowerCase() === profile.displayName.toLowerCase()
      )
      .map((s) => s.classId);

    const unsubReqs = subscribeToStudentJoinRequests(profile.email, (reqs) => {
      const latestByClass = new Map<string, string>();
      for (const req of reqs) {
        if (!latestByClass.has(req.classId)) {
          latestByClass.set(req.classId, req.status);
        }
      }
      const kickedIds = new Set(
        Array.from(latestByClass.entries())
          .filter(([, status]) => status === "kicked")
          .map(([id]) => id)
      );
      const approvedIds = reqs
        .filter((r) => r.status === "approved" && !kickedIds.has(r.classId))
        .map((r) => r.classId);
      const activeDbIds = dbClassIds.filter((id) => !kickedIds.has(id));
      setEnrolledClassIds(Array.from(new Set([...activeDbIds, ...approvedIds])));
    });
    return unsubReqs;
  }, [profile, students]);

  useEffect(() => {
    if (profile?.role !== "student" || !profile.email) return;
    return subscribeToStudentNotifications(profile.email, enrolledClassIds, (notifs) => {
      setStudentNotifs(notifs);
      const dismissed = getDismissedNotifications();
      for (const n of notifs) {
        if (seenNotifIdsRef.current.has(n.id)) continue;
        seenNotifIdsRef.current.add(n.id);
        if (n.createdAt >= sessionStartedAtRef.current && !dismissed.has(n.id)) {
          if (n.kind === "blacklist" || n.kind === "kicked") {
            toast.error(n.title, { description: n.message });
          } else if (n.kind === "warning") {
            toast.warning(n.title, { description: n.message });
          } else {
            toast.info(n.title, { description: n.message });
          }
        }
      }
    });
  }, [profile, enrolledClassIds]);

  async function loadData() {
    const currentDismissed = getDismissedNotifications();
    setDismissedIds(currentDismissed);

    const [classesData, studentsData, tasksData] = await Promise.all([
      getAllClasses(),
      getAllStudents(),
      getAllTasks(),
    ]);
    setClasses(classesData);
    setStudents(studentsData);

    const now = new Date();
    const taskNotifications: NotificationItem[] = tasksData
      .filter((task) => task.dueDate)
      .map((task): NotificationItem | null => {
        const dueDate = new Date(task.dueDate!);
        const daysUntil = differenceInDays(dueDate, now);
        let type: NotificationItem["type"];
        let time: string;
        if (isPast(dueDate) && !isToday(dueDate)) {
          type = "overdue";
          time = `Overdue by ${Math.abs(daysUntil)} day(s)`;
        } else if (isToday(dueDate)) {
          type = "today";
          time = "Due today";
        } else if (isTomorrow(dueDate)) {
          type = "tomorrow";
          time = "Due tomorrow";
        } else if (daysUntil <= 7) {
          type = "upcoming";
          time = `Due in ${daysUntil} days`;
        } else {
          return null;
        }
        const cls = classesData.find((c) => c.id === task.classId);
        return {
          id: task.id,
          classId: task.classId,
          title: task.title,
          description: cls ? `${task.type} - ${cls.name}` : task.type,
          time,
          type,
          isRead: currentDismissed.has(task.id),
        };
      })
      .filter((n): n is NotificationItem => n !== null)
      .sort((a, b) => {
        const order: Record<string, number> = { overdue: 0, today: 1, tomorrow: 2, upcoming: 3 };
        return (order[a.type] ?? 4) - (order[b.type] ?? 4);
      })
      .slice(0, 10);
    setNotifications(taskNotifications);
  }

  const handleMarkAllAsRead = () => {
    const unreadIds = displayedNotifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) {
      toast.info("All notifications are already read");
      return;
    }
    dismissAllNotifications(unreadIds);
    setDismissedIds(getDismissedNotifications());
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    toast.success(`Marked ${unreadIds.length} notifications as read`);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  const getNotificationIcon = (type: NotificationItem["type"]) => {
    switch (type) {
      case "overdue":
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-destructive" />;
      case "blacklist":
      case "kicked":
        return <Ban className="h-4 w-4 text-destructive" />;
      case "today":
        return <Bell className="h-4 w-4 text-chart-4" />;
      case "tomorrow":
        return <Clock className="h-4 w-4 text-chart-3" />;
      default:
        return <Calendar className="h-4 w-4 text-chart-1" />;
    }
  };

  const getBreadcrumbSection = () => {
    if (location.pathname === "/") return "INSTITUTES";
    if (location.pathname.includes("/class/")) return "CLASS WORKSPACE";
    if (location.pathname.includes("/institute/")) return "INSTITUTE";
    if (location.pathname === "/files") return "FILES";
    if (location.pathname === "/reminders") return "REMINDERS";
    if (location.pathname === "/settings") return "SETTINGS";
    return "OVERVIEW";
  };

  const displayedNotifications: NotificationItem[] =
    profile?.role === "student"
      ? studentNotifs.slice(0, 15).map((n) => ({
          id: n.id,
          classId: n.classId,
          title: n.title,
          description: n.message,
          time: n.dueDate ? `Due ${n.dueDate}` : new Date(n.createdAt).toLocaleDateString(),
          type: n.kind,
          isRead: dismissedIds.has(n.id),
        }))
      : notifications;

  const unreadCount = displayedNotifications.filter(
    (n) =>
      !n.isRead &&
      (profile?.role === "student" || n.type === "overdue" || n.type === "today")
  ).length;

  return (
    <div className="min-h-screen flex w-full bg-background text-foreground">
      <AppSidebar isDark={isDark} onToggleTheme={toggleTheme} />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Floating Editorial Topbar */}
        <header className="sticky top-3 z-30 h-14 mx-4 sm:mx-8 mt-3 rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md shadow-sm">
          <div className="h-full max-w-[1320px] mx-auto flex items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-3">
              {/* Mobile Menu Drawer */}
              <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="md:hidden text-foreground" aria-label="Open menu">
                    <Menu className="h-5 w-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="p-0 w-72 border-r-sidebar-border bg-sidebar">
                  <AppSidebar
                    isDark={isDark}
                    onToggleTheme={toggleTheme}
                    onNavigate={() => setMobileMenuOpen(false)}
                    mobile
                  />
                </SheetContent>
              </Sheet>

              {/* Uppercase Breadcrumb */}
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <span>WORKSPACE</span>
                <span className="opacity-50">/</span>
                <span className="text-foreground">{getBreadcrumbSection()}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Search Pill */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="hidden sm:flex items-center justify-between gap-6 h-9 px-3.5 rounded-xl border border-border bg-card text-xs text-muted-foreground hover:border-foreground/25 hover:text-foreground transition-colors min-w-[220px]"
              >
                <span className="flex items-center gap-2">
                  <Search className="h-3.5 w-3.5" />
                  <span>Search anything</span>
                </span>
                <kbd className="font-mono text-[10px] text-muted-foreground/80">⌘K</kbd>
              </button>

              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSearchOpen(true)}
                className="sm:hidden text-muted-foreground hover:text-foreground"
                aria-label="Search"
              >
                <Search className="h-4 w-4" />
              </Button>

              {/* Notifications Popover */}
              <Popover open={notifPopoverOpen} onOpenChange={setNotifPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-muted-foreground hover:text-foreground relative"
                    aria-label="View notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-destructive ring-2 ring-background" />
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[calc(100vw-2rem)] sm:w-80 max-w-80 bg-popover border-border shadow-lg" align="end">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-semibold text-foreground text-sm">
                        {profile?.role === "student" ? "Notifications" : "Upcoming Deadlines"}
                      </h4>
                      {displayedNotifications.some((n) => !n.isRead) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 text-xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkAllAsRead();
                          }}
                        >
                          <CheckCheck className="h-3 w-3" />
                          Mark all read
                        </Button>
                      )}
                    </div>
                    {displayedNotifications.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-4 text-center">
                        {profile?.role === "student" ? "No notifications yet" : "No upcoming deadlines"}
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-80 overflow-y-auto">
                        {displayedNotifications.map((notification) => (
                          <div
                            key={notification.id}
                            className={`flex items-start gap-3 p-2 rounded-xl hover:bg-muted/60 cursor-pointer transition-colors ${notification.isRead ? "opacity-60" : ""
                              }`}
                            onClick={() => {
                              if (!notification.isRead) {
                                dismissNotification(notification.id);
                                setDismissedIds(getDismissedNotifications());
                                setNotifications((prev) =>
                                  prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
                                );
                              }
                              if (profile?.role === "student") {
                                setNotifPopoverOpen(false);
                                setSelectedNotif(notification);
                                return;
                              }
                              const cls = classes.find((c) => c.id === notification.classId);
                              if (cls) {
                                setNotifPopoverOpen(false);
                                navigate(`/institute/${cls.instituteId}/class/${cls.id}?tab=tasks&taskId=${notification.id}`);
                              }
                            }}
                          >
                            {getNotificationIcon(notification.type)}
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm text-foreground truncate ${notification.isRead ? "font-normal" : "font-semibold"}`}>
                                {notification.title}
                              </p>
                              <p className="text-xs text-muted-foreground line-clamp-1">{notification.description}</p>
                              <Badge
                                variant={
                                  notification.type === "overdue" ||
                                  notification.type === "warning" ||
                                  notification.type === "blacklist"
                                    ? "destructive"
                                    : "secondary"
                                }
                                className="text-[11px] mt-1"
                              >
                                {notification.time}
                              </Badge>
                            </div>
                            {!notification.isRead && <div className="h-2 w-2 rounded-full bg-primary shrink-0 mt-1" />}
                          </div>
                        ))}
                      </div>
                    )}
                    {profile?.role !== "student" && (
                      <Button variant="outline" size="sm" className="w-full" onClick={() => navigate("/reminders")}>
                        View all reminders
                      </Button>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-5 sm:px-10 py-8 sm:py-10 animate-fade-in-up">
          <Outlet />
        </main>

        <Footer />
      </div>

      {/* Search Command Dialog */ }
  <CommandDialog open={searchOpen} onOpenChange={setSearchOpen}>
    <CommandInput placeholder="Search classes, students..." />
    <CommandList>
      <CommandEmpty>No results found.</CommandEmpty>
      <CommandGroup heading="Classes">
        {classes.slice(0, 5).map((cls) => (
          <CommandItem
            key={cls.id}
            onSelect={() => {
              navigate(`/institute/${cls.instituteId}/class/${cls.id}`);
              setSearchOpen(false);
            }}
          >
            <GraduationCap className="mr-2 h-4 w-4" />
            {cls.name}
          </CommandItem>
        ))}
      </CommandGroup>
      <CommandGroup heading="Students">
        {students.slice(0, 5).map((student) => (
          <CommandItem
            key={student.id}
            onSelect={() => {
              const cls = classes.find((c) => c.id === student.classId);
              if (cls) {
                navigate(`/institute/${cls.instituteId}/class/${cls.id}?tab=analytics&studentId=${student.id}`);
              }
              setSearchOpen(false);
            }}
          >
            <User className="mr-2 h-4 w-4" />
            {student.name}
          </CommandItem>
        ))}
      </CommandGroup>
    </CommandList>
  </CommandDialog>

  <Dialog open={!!selectedNotif} onOpenChange={(open) => !open && setSelectedNotif(null)}>
    <DialogContent className="sm:max-w-md">
      {selectedNotif && (
        <>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-6">
              {getNotificationIcon(selectedNotif.type)}
              <span>{selectedNotif.title}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedNotif.time}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-foreground whitespace-pre-wrap rounded-xl bg-muted/40 p-3.5 leading-relaxed">
              {selectedNotif.description}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelectedNotif(null)}>
                Close
              </Button>
              {selectedNotif.type !== "kicked" && (
                <Button
                  variant="glow"
                  onClick={() => {
                    const classId = selectedNotif.classId;
                    setSelectedNotif(null);
                    navigate(`/class/${classId}`);
                  }}
                >
                  Open Class
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </DialogContent>
  </Dialog>
    </div >
  );
}