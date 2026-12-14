import type { MouseEvent, ReactNode } from "react";
import { navigate, type Route } from "../router.js";

/** An anchor that changes screen without a page load. */
export function Link({
  to,
  fragment,
  className,
  current,
  children,
}: {
  to: Route;
  /** Goes after `#` in the address. */
  fragment?: string;
  className?: string;
  current?: boolean;
  children: ReactNode;
}) {
  function onClick(event: MouseEvent<HTMLAnchorElement>): void {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    navigate(to, false, fragment);
  }
  return (
    <a
      href={fragment ? `${to}#${fragment}` : to}
      className={className}
      aria-current={current ? "page" : undefined}
      onClick={onClick}
    >
      {children}
    </a>
  );
}
