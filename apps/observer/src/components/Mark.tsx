/** The app mark: an eye in a rounded square. A placeholder (design/DESIGN.md, section 12). */
export function Mark({
  size = 32,
  light = false,
}: {
  size?: number;
  light?: boolean;
}) {
  return (
    <svg
      className={light ? "mark mark--light" : "mark"}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
    >
      <rect className="mark__bg" width="32" height="32" rx="9" />
      <path
        className="mark__eye"
        d="M5 16c3-5 7-7.5 11-7.5S24 11 27 16c-3 5-7 7.5-11 7.5S8 21 5 16Z"
      />
      <circle className="mark__pupil" cx="16" cy="16" r="4.2" />
    </svg>
  );
}
