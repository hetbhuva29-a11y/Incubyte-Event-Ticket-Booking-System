interface StatusBadgeProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  published: "bg-emerald-50 text-emerald-800 border-emerald-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  draft: "bg-amber-50 text-amber-800 border-amber-200",
  cancelled: "bg-rose-50 text-rose-800 border-rose-200",
  completed: "bg-zinc-100 text-zinc-700 border-zinc-200",
  sold_out: "bg-rose-50 text-rose-800 border-rose-200",
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const classes = STYLE_MAP[status] ?? "bg-zinc-100 text-zinc-700 border-zinc-200";
  const label = status.replace("_", " ");
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${classes}`}
    >
      {label}
    </span>
  );
}
