/**
 * The looks the window repeats on kit components, as utility classes.
 *
 * Glass: over macOS's material it is the system's own look; over Windows' flat
 * background it reads as a raised sheet. Written as utilities tailwind-merge
 * recognises (a colour, a backdrop filter, a shadow), so on a kit component
 * they replace its surface instead of fighting it. The values are the window's
 * (style.css), and reduced transparency turns them solid there.
 */
export const GLASS =
  "border-(color:--glass-line) bg-(--glass) backdrop-filter-(--glass-blur)";

/** Denser, for what floats over the dashboard rather than over the window. */
export const GLASS_STRONG =
  "border-(color:--glass-line) bg-(--glass-strong) backdrop-filter-(--glass-blur)";

export const GLASS_SHADOW = "shadow-(--glass-shadow)";

/** The one primary action of a screen glows in the accent, as it always did. */
export const PRIMARY_GLOW = "shadow-[0_10px_24px_-12px_var(--accent-strong)]";
