import * as React from "react";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ Button */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * `accent` is the rationed lime fill — at most one per viewport (DESIGN.md).
   * `primary` is the engraved dark fill that carries most CTAs.
   */
  variant?: "accent" | "primary" | "ghost" | "quiet" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
};

const BUTTON_VARIANTS: Record<NonNullable<ButtonProps["variant"]>, string> = {
  accent:
    "rounded-full bg-lime text-void hover:bg-moss-80 disabled:hover:bg-lime",
  primary:
    "rounded-[12px] border border-phosphor/60 bg-ground text-phosphor hover:border-phosphor hover:bg-carbon",
  ghost:
    "rounded-[12px] border border-circuit bg-transparent text-phosphor hover:border-phosphor",
  quiet: "rounded-[12px] text-sage-60 hover:bg-carbon hover:text-phosphor",
  danger:
    "rounded-[12px] border border-signal-red/40 bg-transparent text-signal-red hover:border-signal-red hover:bg-signal-red/10",
};

const BUTTON_SIZES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-8 px-3.5 text-[13px] gap-1.5",
  md: "h-10 px-5 text-sm gap-2",
  lg: "h-12 px-6 text-[15px] gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium tracking-[-0.022em] whitespace-nowrap",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime",
        "disabled:cursor-not-allowed disabled:opacity-40",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "size-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent",
        className,
      )}
      aria-hidden
    />
  );
}

/* -------------------------------------------------------------------- Card */

/** Flat by design: a hairline border carries the depth, never a shadow. */
export function Card({
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn(
        "rounded-[8px] border border-circuit/40 bg-ground",
        className,
      )}
    />
  );
}

/* ------------------------------------------------------------------- Badge */

type Tone = "neutral" | "accent" | "live" | "warn" | "danger" | "muted";

const TONES: Record<Tone, string> = {
  // The one filled-lime case: an actually-live status, not decoration.
  accent: "bg-lime text-void",
  live: "border border-lime/40 bg-lime/10 text-lime",
  neutral: "border border-circuit/60 text-sage-60",
  warn: "border border-signal-amber/40 bg-signal-amber/10 text-signal-amber",
  danger: "border border-signal-red/40 bg-signal-red/10 text-signal-red",
  muted: "border border-circuit/30 text-deep-fern",
};

const DOTS: Record<Tone, string> = {
  accent: "bg-void",
  live: "bg-lime",
  neutral: "bg-sage-40",
  warn: "bg-signal-amber",
  danger: "bg-signal-red",
  muted: "bg-deep-fern",
};

export function Badge({
  tone = "neutral",
  dot,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-[0.05em] uppercase",
        TONES[tone],
        className,
      )}
    >
      {dot && <span className={cn("size-1.5 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------- Input */

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      {...rest}
      className={cn(
        "h-11 w-full rounded-[8px] border border-circuit/60 bg-void px-3.5 text-sm text-phosphor",
        "tracking-[-0.022em] placeholder:text-sage-40",
        "focus:border-lime focus:outline-none",
        "disabled:bg-ground disabled:text-sage-40",
        className,
      )}
    />
  );
});

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-2">
      <span className="eyebrow block">{label}</span>
      {children}
      {error ? (
        <span className="block text-xs text-signal-red">{error}</span>
      ) : hint ? (
        <span className="block text-xs text-sage-40">{hint}</span>
      ) : null}
    </label>
  );
}

/* ------------------------------------------------------------- Empty state */

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
      {icon && (
        <div className="flex size-11 items-center justify-center rounded-[8px] border border-circuit/40 text-sage-40">
          {icon}
        </div>
      )}
      <div className="space-y-1.5">
        <p className="font-display text-[15px] text-phosphor">{title}</p>
        {description && (
          <p className="mx-auto max-w-xs text-[13px] text-sage-40">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ Tokens */

export const TIER_LABEL = {
  "2W": "2-Wheeler",
  COMPACT: "Compact",
  SUV: "SUV",
} as const;

export const TIER_SHORT = {
  "2W": "2W",
  COMPACT: "Compact",
  SUV: "SUV",
} as const;

export function rupees(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}
