/** Placeholder mark: an eye in a rounded square. Fills come from CSS classes. */
export function AppMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      className="app-mark"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <rect className="app-mark__tile" width="32" height="32" rx="9" />
      <path
        className="app-mark__eye"
        d="M5 16c3-5 7-7.5 11-7.5S24 11 27 16c-3 5-7 7.5-11 7.5S8 21 5 16Z"
      />
      <circle className="app-mark__pupil" cx="16" cy="16" r="4.2" />
    </svg>
  );
}
