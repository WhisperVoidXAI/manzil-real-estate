import { cn } from "@/lib/utils";

export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-9 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id="mz-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3b65f5" /><stop offset="1" stopColor="#1e2d89" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#mz-g)" />
      <path d="M14 30 32 15l18 15v19a3 3 0 0 1-3 3H38V38H26v14h-9a3 3 0 0 1-3-3z" fill="#fff" />
      <circle cx="32" cy="29" r="4" fill="#e9bf5c" />
    </svg>
  );
}

export function Logo({ label = "Manzil", className, light }: { label?: string; className?: string; light?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Mark />
      <span className={cn("font-display text-xl font-bold tracking-tight", light ? "text-white" : "text-ink")}>{label}</span>
    </span>
  );
}
