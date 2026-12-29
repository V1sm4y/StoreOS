import { useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import {
  Bot,
  Boxes,
  FlaskConical,
  LayoutDashboard,
  Menu,
  MessagesSquare,
  Package,
  Plug,
  Settings,
  ShoppingBag,
  TrendingUp,
  X,
  type LucideIcon,
} from "lucide-react";

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

export const navItems: NavItem[] = [
  { label: "Overview", to: "/", icon: LayoutDashboard, end: true },
  { label: "Inventory", to: "/inventory", icon: Boxes },
  { label: "Demand Forecasting", to: "/forecasting", icon: TrendingUp },
  { label: "Merchant AI", to: "/merchant-ai", icon: Bot },
  { label: "Customer AI", to: "/customer-ai", icon: MessagesSquare },
  { label: "Orders", to: "/orders", icon: ShoppingBag },
  { label: "Products", to: "/products", icon: Package },
  { label: "Integrations", to: "/integrations", icon: Plug },
  { label: "Settings", to: "/settings", icon: Settings },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-[#0d1424] text-slate-300">
      <div className="flex h-16 items-center justify-between border-b border-white/[0.07] px-5">
        <NavLink to="/" onClick={onNavigate} className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white shadow-sm">
            <Boxes className="h-4.5 w-4.5" strokeWidth={2} />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">StoreOS</p>
            <p className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
              Commerce OS
            </p>
          </div>
        </NavLink>
        {onNavigate && (
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onNavigate}
            className="rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Main navigation">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
          Workspace
        </p>
        <ul className="space-y-1">
          {navItems.map(({ label, to, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-indigo-500/15 text-white ring-1 ring-inset ring-indigo-400/20"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive
                          ? "text-indigo-400"
                          : "text-slate-500 group-hover:text-slate-300"
                      }`}
                      strokeWidth={1.9}
                    />
                    <span className="truncate">{label}</span>
                    {isActive && (
                      <span className="ml-auto h-1.5 w-1.5 rounded-full bg-indigo-400" />
                    )}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <div className="border-t border-white/[0.07] p-4">
        <div className="rounded-lg border border-white/[0.06] bg-white/[0.03] p-3">
          <p className="text-[11px] font-semibold text-slate-200">Prototype mode</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
            Simulated data only. No Shopify store or backend services are connected.
          </p>
        </div>
        <div className="mt-3 flex items-center gap-2.5 px-1">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-700 text-[11px] font-semibold text-white">
            SV
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-200">Demo Workspace</p>
            <p className="truncate text-[10px] text-slate-500">Merchant preview</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const current = navItems.find(
    (item) =>
      item.to === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(item.to),
  );

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative h-full w-72 max-w-[85vw] shadow-2xl">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-slate-400 sm:inline">StoreOS</span>
              <span className="hidden text-slate-300 sm:inline">/</span>
              <span className="font-semibold text-slate-900">
                {current?.label ?? "Overview"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
              <FlaskConical className="h-3.5 w-3.5 text-indigo-500" />
              <span className="hidden sm:inline">Simulated data</span>
            </span>
            <span className="hidden h-7 w-px bg-slate-200 sm:block" />
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-100">
              SV
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
