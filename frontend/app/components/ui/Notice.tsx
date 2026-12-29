import { FlaskConical, Info, TriangleAlert } from "lucide-react";

type NoticeVariant = "info" | "warning" | "simulated";

const noticeStyles: Record<NoticeVariant, { wrapper: string; icon: React.ReactNode }> = {
  info: {
    wrapper: "border-sky-200/80 bg-sky-50/70 text-sky-900",
    icon: <Info className="h-4 w-4 shrink-0 text-sky-600" />,
  },
  warning: {
    wrapper: "border-amber-200/80 bg-amber-50/70 text-amber-900",
    icon: <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600" />,
  },
  simulated: {
    wrapper: "border-slate-200 bg-slate-50/90 text-slate-700",
    icon: <FlaskConical className="h-4 w-4 shrink-0 text-indigo-500" />,
  },
};

interface NoticeProps {
  variant?: NoticeVariant;
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function Notice({
  variant = "simulated",
  title,
  children,
  className = "",
}: NoticeProps) {
  const style = noticeStyles[variant];
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-xs leading-relaxed ${style.wrapper} ${className}`}
    >
      {style.icon}
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <p className={title ? "mt-0.5 opacity-90" : ""}>{children}</p>
      </div>
    </div>
  );
}
