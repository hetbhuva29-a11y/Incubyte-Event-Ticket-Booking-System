interface StatusBadgeProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  confirmed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  draft: "bg-amber-50 text-amber-700 ring-amber-600/20",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-600/20",
  completed: "bg-slate-100 text-slate-700 ring-slate-500/20",
  sold_out: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const classes = STYLE_MAP[status] ?? "bg-slate-100 text-slate-700 ring-slate-500/20";
  const label = status.replace("_", " ");
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${classes}`}
    >
      {label}
    </span>
  );
}
