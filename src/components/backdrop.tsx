/**
 * Clean minimalist canvas backdrop.
 * Zero blurred blobs, zero diagonal stripes — keeps the 60% Warm Alabaster
 * canvas calm, airy, and legible.
 */
export function Backdrop() {
  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 -z-10 bg-background"
    />
  );
}
