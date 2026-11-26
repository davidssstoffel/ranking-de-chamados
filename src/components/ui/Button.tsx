import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "./styles";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-bg active:opacity-80",
  secondary: "border border-border bg-surface-2 text-fg active:bg-border/60",
  danger: "bg-alert-15 text-white active:opacity-80",
  ghost: "text-muted active:bg-surface-2",
};

/** Botão com área de toque ≥ 44 px (recomendação para telas sensíveis ao toque). */
export function Button({
  variant = "secondary",
  size = "md",
  icon,
  className,
  children,
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm" | "md";
  icon?: ReactNode;
}) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex items-center justify-center whitespace-nowrap rounded-xl font-medium transition-opacity disabled:opacity-50",
        size === "md" ? "h-11 px-4 text-base" : "h-9 px-3 text-sm",
        VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {icon && <span className={cx("flex-none", children ? "mr-2" : "")}>{icon}</span>}
      {children}
    </button>
  );
}
