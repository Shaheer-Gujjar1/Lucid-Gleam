import { AppSidebar } from "./AppSidebar";
import { Footer } from "./Footer";
import { Outlet, useNavigate, useLocation } from "react-router-dom";
import { GraduationCap, Bell, Search, User, AlertTriangle, Clock, Calendar, CheckCheck, Menu, Ban, Home, FolderOpen, Settings as SettingsIcon, QrCode, ArrowLeft } from "lucide-react";
import { QrScannerDialog } from "@/components/QrScannerDialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDarkMode } from "@/hooks/useDarkMode";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import {
  ResponsiveDialog,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { UserAvatar } from "@/components/ui/user-avatar";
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
  type: "overdue" | "today" | "tomorrow" | "upcoming" | "warning" | "blacklist" | "task" | "kicked" | "approved";
  isRead: boolean;
}

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const isStudent = profile?.role === "student";
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileScannerOpen, setMobileScannerOpen] = useState(false);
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
  const { isDark, toggleDarkMode: toggleTheme } = useDarkMode();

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
          } else if (n.kind === "approved") {
            toast.success(n.title, { description: n.message });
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
    if (isStudent) {
      setSearchOpen(false);
      return;
    }
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [isStudent]);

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

  const isMobile = useIsMobile();
  const isNestedRoute =
    location.pathname.includes("/institute/") ||
    location.pathname.includes("/class/") ||
    location.pathname === "/join";

  const getMobileTitle = () => {
    if (location.pathname === "/") return isStudent ? "My Classes" : "Institutes";
    if (location.pathname.includes("/class/")) return "Class Workspace";
    if (location.pathname.includes("/institute/")) return "Classes";
    if (location.pathname === "/files") return "Files";
    if (location.pathname === "/reminders") return "Reminders";
    if (location.pathname === "/settings") return "Settings";
    if (location.pathname === "/join") return "Join Class";
    return "Mark Me";
  };

  const renderNotificationsBody = () => (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-foreground text-sm">
          {isStudent ? "Notifications" : "Upcoming Deadlines"}
        </h4>
        {displayedNotifications.some((n) => !n.isRead) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={(e) => {
              e.stopPropagation();
              handleMarkAllAsRead();
            }}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </Button>
        )}
      </div>
      {displayedNotifications.length === 0 ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          {isStudent ? "No notifications yet" : "No upcoming deadlines"}
        </p>
      ) : (
        <div className="space-y-2 max-h-[55dvh] md:max-h-80 overflow-y-auto pr-0.5">
          {displayedNotifications.map((notification) => (
            <div
              key={notification.id}
              className={`flex items-start gap-3 p-2.5 rounded-xl hover:bg-muted/60 active:bg-muted/70 cursor-pointer transition-colors ${
                notification.isRead ? "opacity-60" : ""
              }`}
              onClick={() => {
                if (!notification.isRead) {
                  dismissNotification(notification.id);
                  setDismissedIds(getDismissedNotifications());
                  setNotifications((prev) =>
                    prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
                  );
                }
                if (isStudent) {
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
                <p className="text-xs text-muted-foreground line-clamp-2">{notification.description}</p>
                <Badge
                  variant={
                    notification.type === "overdue" ||
                    notification.type === "warning" ||
                    notification.type === "blacklist" ||
                    notification.type === "kicked"
                      ? "destructive"
                      : "secondary"
                  }
                  className="text-[11px] mt-1.5"
                >
                  {notification.time}
                </Badge>
              </div>
              {!notification.isRead && <div className="h-2 w-2 rounded-full bg-primary shrink-0 mt-1.5" />}
            </div>
          ))}
        </div>
      )}
      {!isStudent && (
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => {
            setNotifPopoverOpen(false);
            navigate("/reminders");
          }}
        >
          View all reminders
        </Button>
      )}
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex w-full bg-background text-foreground">
      <AppSidebar isDark={isDark} onToggleTheme={toggleTheme} />

      <div className="flex-1 flex flex-col min-w-0 min-h-[100dvh]">
        {/* Mobile Editorial Top Header / Desktop Floating Topbar */}
        <header className="sticky top-0 md:top-3 z-30 min-h-[56px] md:h-14 md:mx-8 md:mt-3 md:rounded-2xl border-b md:border border-border/70 bg-background/85 md:bg-card/90 backdrop-blur-xl shadow-none md:shadow-sm pt-[max(1.25rem,calc(env(safe-area-inset-top)+0.75rem))] md:pt-0">
          <div className="h-14 max-w-[1320px] mx-auto flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {/* Mobile Left Navigation: Back pill on nested routes, Profile Avatar Drawer trigger on root routes */}
              {isNestedRoute ? (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => navigate(-1)}
                  className="md:hidden h-10 w-10 rounded-full bg-muted/60 hover:bg-muted shrink-0 text-foreground"
                  aria-label="Go back"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
              ) : (
                <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
                  <SheetTrigger asChild>
                    <button
                      type="button"
                      className="md:hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sidebar text-sidebar-foreground ring-2 ring-primary/40 overflow-hidden active:scale-95 transition-transform"
                      aria-label="Open profile menu"
                    >
                      <UserAvatar
                        photoURL={profile?.photoURL}
                        name={profile?.displayName}
                        email={profile?.email}
                        className="h-full w-full"
                        textClassName="text-xs"
                      />
                    </button>
                  </SheetTrigger>
                  <SheetContent side="left" className="p-0 w-72 border-r-sidebar-border bg-sidebar">
                    <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                    <AppSidebar
                      isDark={isDark}
                      onToggleTheme={toggleTheme}
                      onNavigate={() => setMobileMenuOpen(false)}
                      mobile
                    />
                  </SheetContent>
                </Sheet>
              )}

              {/* Mobile Editorial Title */}
              <div className="md:hidden min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground leading-none mb-0.5">
                  Mark Me
                </p>
                <span className="block text-base font-extrabold tracking-tight text-foreground truncate leading-tight">
                  {getMobileTitle()}
                </span>
              </div>

              {/* Desktop Uppercase Breadcrumb */}
              <div className="hidden md:flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground truncate">
                <span>WORKSPACE</span>
                <span className="opacity-50">/</span>
                <span className="text-foreground truncate">{getBreadcrumbSection()}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-3 shrink-0">
              {!isStudent && (
                <>
                  {/* Desktop Search Pill */}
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
                    className="sm:hidden h-11 w-11 text-muted-foreground hover:text-foreground"
                    aria-label="Search"
                  >
                    <Search className="h-5 w-5" />
                  </Button>
                </>
              )}

              {/* Notifications: Bottom Sheet on mobile, Popover on desktop */}
              {isMobile ? (
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setNotifPopoverOpen(true)}
                    className="h-11 w-11 text-muted-foreground hover:text-foreground relative"
                    aria-label="View notifications"
                  >
                    <Bell className="h-5 w-5" />
                    {unreadCount > 0 && (
                      <span className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-background" />
                    )}
                  </Button>
                  <Drawer open={notifPopoverOpen} onOpenChange={setNotifPopoverOpen}>
                    <DrawerContent className="px-4 pb-6">
                      <DrawerHeader className="px-0 pt-2 pb-1 text-left">
                        <DrawerTitle className="sr-only">Notifications</DrawerTitle>
                      </DrawerHeader>
                      {renderNotificationsBody()}
                    </DrawerContent>
                  </Drawer>
                </>
              ) : (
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
                  <PopoverContent className="w-80 bg-popover border-border shadow-lg" align="end">
                    {renderNotificationsBody()}
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-10 py-5 sm:py-10 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-10 animate-fade-in-up">
          <Outlet />
        </main>

        <div className="hidden md:block">
          <Footer />
        </div>

        {/* Floating Deep Forest Bottom Dock (Mobile) */}
        <nav
          aria-label="Mobile Navigation"
          className="md:hidden fixed bottom-3 inset-x-3.5 z-40 rounded-[26px] border border-sidebar-border/90 bg-sidebar/95 text-sidebar-foreground backdrop-blur-xl px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_14px_38px_-6px_rgba(6,15,10,0.45)]"
        >
          {isStudent ? (
            <div className="flex flex-row items-center justify-around">
              <button
                type="button"
                onClick={() => navigate("/")}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl text-[10px] font-semibold transition-all duration-200 active:scale-95 ${
                  location.pathname === "/" || location.pathname.startsWith("/class/")
                    ? "text-sidebar-foreground"
                    : "text-sidebar-foreground/65"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-all ${
                    location.pathname === "/" || location.pathname.startsWith("/class/")
                      ? "bg-primary text-primary-foreground shadow-[0_0_16px_hsl(var(--primary)/0.4)]"
                      : ""
                  }`}
                >
                  <Home className="h-4 w-4" />
                </span>
                <span>Classes</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileScannerOpen(true)}
                className="flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl text-[10px] font-bold text-primary transition-transform active:scale-95"
              >
                <span className="flex h-14 w-14 -mt-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_8px_24px_hsl(var(--primary)/0.5)] ring-4 ring-background">
                  <QrCode className="h-5 w-5" />
                </span>
                <span>Scan QR</span>
              </button>

              <button
                type="button"
                onClick={() => setNotifPopoverOpen(true)}
                className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl text-[10px] font-semibold transition-all duration-200 active:scale-95 ${
                  notifPopoverOpen ? "text-sidebar-foreground" : "text-sidebar-foreground/65"
                }`}
              >
                <span className="relative flex h-7 w-11 items-center justify-center rounded-full">
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-2.5 h-2 w-2 rounded-full bg-destructive ring-2 ring-sidebar" />
                  )}
                </span>
                <span>Alerts</span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/settings")}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl text-[10px] font-semibold transition-all duration-200 active:scale-95 ${
                  location.pathname === "/settings" ? "text-sidebar-foreground" : "text-sidebar-foreground/65"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-all ${
                    location.pathname === "/settings"
                      ? "bg-primary text-primary-foreground shadow-[0_0_16px_hsl(var(--primary)/0.4)]"
                      : ""
                  }`}
                >
                  <SettingsIcon className="h-4 w-4" />
                </span>
                <span>Settings</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-row items-center justify-around">
              {[
                { label: "Home", path: "/", icon: Home, active: location.pathname === "/" || location.pathname.startsWith("/institute/") },
                { label: "Files", path: "/files", icon: FolderOpen, active: location.pathname === "/files" },
                { label: "Reminders", path: "/reminders", icon: Bell, active: location.pathname === "/reminders" },
                { label: "Settings", path: "/settings", icon: SettingsIcon, active: location.pathname === "/settings" },
              ].map(({ label, path, icon: Icon, active }) => (
                <button
                  key={path}
                  type="button"
                  onClick={() => navigate(path)}
                  className={`flex flex-1 flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-2xl text-[10px] font-semibold transition-all duration-200 active:scale-95 ${
                    active ? "text-sidebar-foreground" : "text-sidebar-foreground/65"
                  }`}
                >
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-all ${
                      active ? "bg-primary text-primary-foreground shadow-[0_0_16px_hsl(var(--primary)/0.4)]" : ""
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </nav>

        {isStudent && (
          <QrScannerDialog open={mobileScannerOpen} onOpenChange={setMobileScannerOpen} />
        )}
      </div>

      {/* Teacher Search Command Dialog */}
      {!isStudent && (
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
      )}

  <ResponsiveDialog open={!!selectedNotif} onOpenChange={(open) => !open && setSelectedNotif(null)}>
    <ResponsiveDialogContent className="sm:max-w-md">
      {selectedNotif && (
        <>
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle className="flex items-center gap-2 pr-6">
              {getNotificationIcon(selectedNotif.type)}
              <span>{selectedNotif.title}</span>
            </ResponsiveDialogTitle>
            <ResponsiveDialogDescription className="text-xs">
              {selectedNotif.time}
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-foreground whitespace-pre-wrap rounded-xl bg-muted/40 p-3.5 leading-relaxed">
              {selectedNotif.description}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" className="flex-1 sm:flex-initial" onClick={() => setSelectedNotif(null)}>
                Close
              </Button>
              {selectedNotif.type !== "kicked" && (
                <Button
                  variant="glow"
                  className="flex-1 sm:flex-initial"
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
    </ResponsiveDialogContent>
  </ResponsiveDialog>
    </div >
  );
}