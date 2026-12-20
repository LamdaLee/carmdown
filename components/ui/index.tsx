"use client";

import { clsx, type ClassValue } from "clsx";
import { X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ------------------------------------------------------------------ Button
type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "md" | "lg";
};
export function Button({ variant = "secondary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors select-none",
        "disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        size === "md" ? "min-h-12 px-4 text-base" : "min-h-14 px-5 text-lg",
        variant === "primary" && "bg-primary text-primary-ink active:brightness-95",
        variant === "secondary" && "bg-surface-2 text-ink active:bg-line",
        variant === "ghost" && "text-ink active:bg-surface-2",
        variant === "danger" && "bg-danger-soft text-danger active:brightness-95",
        className,
      )}
    />
  );
}

// -------------------------------------------------------------------- Card
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={cn("rounded-[20px] bg-surface p-4 sm:p-5 border border-line", className)} />;
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between mb-3">
      <h2 className="display text-xl font-bold before:mb-2 before:block before:h-1 before:w-7 before:bg-primary">{children}</h2>
      {right}
    </div>
  );
}

// ------------------------------------------------------------------- Field
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-sm text-muted">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-base text-ink placeholder:text-muted/70 focus:outline-2 focus:outline-primary";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputClass, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(inputClass, "py-2.5", props.className)} />;
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(inputClass, props.className)} />;
}

// --------------------------------------------------------- Segmented / Chips
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  className?: string;
}) {
  return (
    <div role="radiogroup" className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-12 rounded-xl px-4 text-base font-semibold border transition-colors",
            value === o.value ? "bg-primary text-primary-ink border-primary" : "bg-surface border-line text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// -------------------------------------------------------------------- Sheet
/** Bottom sheet on mobile, centred modal on ≥ md. Uses native <dialog>. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={cn(
        "m-0 mt-auto w-full max-w-none max-h-[92dvh] rounded-t-3xl bg-surface text-ink p-0 backdrop:bg-black/40",
        "md:m-auto md:max-w-lg md:rounded-3xl",
      )}
    >
      {open && (
        <div className="flex flex-col max-h-[92dvh]">
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <h2 className="text-xl font-bold">{title}</h2>
            <button aria-label="닫기" onClick={onClose} className="size-12 -mr-2 grid place-items-center rounded-full active:bg-surface-2">
              <X className="size-6" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      )}
    </dialog>
  );
}

// ------------------------------------------------------------------- Banner
export function Banner({
  tone,
  children,
  className,
}: {
  tone: "danger" | "warning" | "info" | "neutral";
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "rounded-2xl px-4 py-3 text-base leading-relaxed",
        tone === "danger" && "bg-danger-soft text-danger font-semibold",
        tone === "warning" && "bg-warning-soft text-warning font-semibold",
        tone === "info" && "bg-primary-soft text-ink",
        tone === "neutral" && "bg-surface-2 text-ink",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted py-6 text-center">{children}</p>;
}
