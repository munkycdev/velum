/**
 * The Velum mark (docs/VisualIdentity.md): three peer layers on a soft square
 * footprint, gentle diagonal drift, and a centre clearing that emerges from
 * the overlap rather than being drawn. No wordmark, no letters, no accent
 * colour — value shifts only, so it reads the same in light and dark.
 */

import type { JSX } from 'react';

export function Mark({ size = 24 }: { size?: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Velum"
      fill="none"
    >
      {/* Back layer: anchors, slightly darker. */}
      <rect
        x="10"
        y="10"
        width="28"
        height="28"
        rx="8"
        fill="currentColor"
        opacity="0.34"
      />
      {/* Middle layer: true neutral, nudged down-right. */}
      <rect
        x="14"
        y="14"
        width="28"
        height="28"
        rx="8"
        fill="currentColor"
        opacity="0.24"
      />
      {/* Front layer: lightest, nudged up-left. Overlaps darken gently. */}
      <rect
        x="6"
        y="6"
        width="28"
        height="28"
        rx="8"
        fill="currentColor"
        opacity="0.18"
      />
    </svg>
  );
}
