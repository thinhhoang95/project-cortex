import type { ComponentPropsWithRef } from "react";

type SelectProps = Omit<ComponentPropsWithRef<"select">, "size" | "multiple"> & {
  size?: "sm" | "md";
  /** No box around it, for a select that sits in a toolbar. */
  bare?: boolean;
};

// Written out in full: Tailwind drops classes from globals.css whose names it does not find in the source.
const SIZES = { sm: "app-select-sm", md: "app-select-md" };

/**
 * The select of the app. It takes the same options and events as a native one. Its look, the open list included, is
 * `.app-select` in globals.css; use `className` only for its width and height.
 */
export default function Select({ size = "md", bare = false, className = "", ...props }: SelectProps) {
  return <select {...props} className={`app-select ${SIZES[size]} ${bare ? "app-select-bare" : ""} ${className}`} />;
}
