import { useEffect, useRef, useState } from "react";
import { Home, FolderOpen, Settings, Bell, Sun, Moon, Building2, BookOpen, LogOut } from "lucide-react";
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAllInstitutes, getClassesByInstitute, Institute, Class } from "@/lib/db";
import { subscribeToDataChanges } from "@/lib/dataEvents";
import { useAuth } from "@/contexts/AuthContext";

interface AppSidebarProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate?: () => void;
  mobile?: boolean;
}

export function AppSidebar({ isDark, onToggleTheme, onNavigate, mobile = false }: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, signOut } = useAuth();
  const handleSignOut = async () => {
    setProfileOpen(false);
    onNavigate?.();
    await signOut();
    navigate("/login", { replace: true });
  };
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [classesMap, setClassesMap] = useState<Record<string, Class[]>>({});
  const [profileOpen, setProfileOpen] = useState(false);
  const profileCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isStudent = profile?.role === "student";

  const openProfile = () => {
    if (profileCloseTimerRef.current) {
      clearTimeout(profileCloseTimerRef.current);
      profileCloseTimerRef.current = null;
    }
    setProfileOpen(true);
  };

  const closeProfile = () => {
    if (profileCloseTimerRef.current) clearTimeout(profileCloseTimerRef.current);
    profileCloseTimerRef.current = setTimeout(() => setProfileOpen(false), 150);
  };

  useEffect(() => {
    if (isStudent) return;
    loadData();
    const unsubscribe = subscribeToDataChanges((event) => {
      if (event.type === "institute" || event.type === "class") {
        loadData();
      }
    });
    return unsubscribe;
  }, [isStudent]);

  async function loadData() {
    const allInstitutes = await getAllInstitutes();
    setInstitutes(allInstitutes);
    const classMap: Record<string, Class[]> = {};
    for (const inst of allInstitutes) {
      classMap[inst.id] = await getClassesByInstitute(inst.id);
    }
    setClassesMap(classMap);
  }

  const navItems = isStudent
    ? [
        { to: "/", label: "Portal", icon: Home, active: location.pathname === "/" },
        { to: "/settings", label: "Settings", icon: Settings, active: location.pathname === "/settings" },
      ]
    : [
        { to: "/", label: "Institutes", icon: Home, active: location.pathname === "/" },
        { to: "/files", label: "Files", icon: FolderOpen, active: location.pathname === "/files" },
        { to: "/reminders", label: "Reminders", icon: Bell, active: location.pathname === "/reminders" },
        { to: "/settings", label: "Settings", icon: Settings, active: location.pathname === "/settings" },
      ];

  if (mobile) {
    return (
      <div className="flex h-full flex-col justify-between bg-sidebar text-sidebar-foreground p-4">
        <div className="space-y-6">
          <Link to="/" onClick={onNavigate} className="flex items-center gap-3 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl overflow-hidden shadow-[0_0_20px_hsl(var(--primary)/0.35)]">
              <img src="/logo.png" alt="Mark Me" className="h-full w-full object-cover" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-sidebar-foreground">Mark Me</p>
              <p className="text-[11px] text-sidebar-foreground/60">Lumen Lab</p>
            </div>
          </Link>

          <nav className="space-y-1.5">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
                  item.active
                    ? "bg-primary text-primary-foreground font-semibold shadow-[0_0_20px_hsl(var(--primary)/0.35)]"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <item.icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {institutes.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-sidebar-border">
              <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/50">
                Institutes
              </p>
              <div className="space-y-1">
                {institutes.map((inst) => (
                  <div key={inst.id} className="space-y-0.5">
                    <NavLink
                      to={`/institute/${inst.id}`}
                      onClick={onNavigate}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{inst.name}</span>
                    </NavLink>
                    {classesMap[inst.id]?.map((cls) => (
                      <NavLink
                        key={cls.id}
                        to={`/institute/${inst.id}/class/${cls.id}`}
                        onClick={onNavigate}
                        className="flex items-center gap-2 rounded-lg pl-8 pr-3 py-1 text-xs text-sidebar-foreground/60 hover:text-primary"
                      >
                        <BookOpen className="h-3 w-3 shrink-0" />
                        <span className="truncate">{cls.name}</span>
                      </NavLink>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-sidebar-border pt-4 px-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">
              {profile?.initials || "MM"}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-sidebar-foreground/90 truncate">{profile?.displayName}</p>
              <p className="text-[10px] uppercase tracking-wider text-sidebar-foreground/55">{profile?.role}</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground transition-colors"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-lg text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-destructive transition-colors"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={0}>
      <aside className="hidden md:flex w-[68px] shrink-0 flex-col items-center justify-between py-4 bg-sidebar text-sidebar-foreground border border-sidebar-border/80 rounded-2xl shadow-xl sticky top-3 h-[calc(100vh-1.5rem)] my-3 ml-3 z-40">
      <div className="flex flex-col items-center gap-6">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl overflow-hidden shadow-[0_0_24px_hsl(var(--primary)/0.4)] hover:scale-105 transition-transform"
              aria-label="Mark Me Home"
            >
              <img src="/logo.png" alt="Mark Me" className="h-full w-full object-cover" />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="right">Mark Me</TooltipContent>
        </Tooltip>

        <nav className="flex flex-col items-center gap-2.5">
          {navItems.map((item) => (
            <Tooltip key={item.to}>
              <TooltipTrigger asChild>
                <NavLink
                  to={item.to}
                  aria-label={item.label}
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150",
                    item.active
                      ? "bg-primary text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.45)]"
                      : "text-sidebar-foreground/55 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                  )}
                >
                  <item.icon className="h-[18px] w-[18px]" />
                </NavLink>
              </TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          ))}

          {institutes.length > 0 && (
            <Popover>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label="Quick switch institute"
                      className={cn(
                        "flex h-10 w-10 items-center justify-center rounded-xl transition-all duration-150",
                        location.pathname.includes("/institute/")
                          ? "bg-primary text-primary-foreground shadow-[0_0_24px_hsl(var(--primary)/0.45)]"
                          : "text-sidebar-foreground/55 hover:text-sidebar-foreground hover:bg-sidebar-accent"
                      )}
                    >
                      <Building2 className="h-[18px] w-[18px]" />
                    </button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="right">Quick Switch</TooltipContent>
              </Tooltip>
              <PopoverContent side="right" align="start" className="w-64 p-2">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Institutes &amp; Classes
                </p>
                <div className="mt-1 space-y-1 max-h-72 overflow-y-auto">
                  {institutes.map((inst) => (
                    <div key={inst.id} className="space-y-0.5">
                      <Link
                        to={`/institute/${inst.id}`}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-muted transition-colors"
                      >
                        <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="truncate">{inst.name}</span>
                      </Link>
                      {classesMap[inst.id]?.map((cls) => (
                        <Link
                          key={cls.id}
                          to={`/institute/${inst.id}/class/${cls.id}`}
                          className="flex items-center gap-2 rounded-lg pl-7 pr-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <BookOpen className="h-3 w-3" />
                          <span className="truncate">{cls.name}</span>
                        </Link>
                      ))}
                    </div>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}
        </nav>
      </div>

      <div className="flex flex-col items-center gap-3">
        <Popover open={profileOpen} onOpenChange={setProfileOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Open profile menu"
              onMouseEnter={openProfile}
              onMouseLeave={closeProfile}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground text-[11px] font-bold overflow-hidden ring-2 ring-transparent hover:ring-primary/50 transition-all"
            >
              {profile?.photoURL ? (
                <img src={profile.photoURL} alt={profile.displayName} className="h-full w-full object-cover" />
              ) : (
                profile?.initials || "MM"
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="right"
            align="end"
            onMouseEnter={openProfile}
            onMouseLeave={closeProfile}
            className="w-64 p-3 space-y-3"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold overflow-hidden">
                {profile?.photoURL ? (
                  <img src={profile.photoURL} alt={profile.displayName} className="h-full w-full object-cover" />
                ) : (
                  profile?.initials || "MM"
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-foreground truncate">{profile?.displayName}</p>
                <p className="text-xs text-muted-foreground truncate">{profile?.email}</p>
                <Badge variant="secondary" className="mt-1 text-[10px] uppercase tracking-wider">
                  {profile?.role}
                </Badge>
              </div>
            </div>
            <div className="border-t border-border pt-2 flex flex-col gap-1">
              <Button variant="ghost" size="sm" className="justify-start gap-2 h-8 text-xs" asChild>
                <Link to="/settings">
                  <Settings className="h-3.5 w-3.5" />
                  Account &amp; Settings
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                className="justify-start gap-2 h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle theme"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">{isDark ? "Light mode" : "Dark mode"}</TooltipContent>
        </Tooltip>
      </div>
    </aside>
    </TooltipProvider>
  );
}
