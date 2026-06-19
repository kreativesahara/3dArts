/* ─────────────────────────────────────────────────────────────
   Per-frame lighting effects layered on top of the static
   lighting rig built by buildLighting.
   ───────────────────────────────────────────────────────────── */

// Subtle pulsing for the warm/cyan accent point lights — gives the
// garage an "alive" ambience without any per-light bookkeeping.
export function pulseAccentLights(lightsArr, elapsedTime) {
  if (lightsArr.length === 0) return;

  const accentIdx = lightsArr.findIndex((l) => l.isPointLight && l.color.getHex() === 0xff6b35);
  if (accentIdx !== -1) {
    lightsArr[accentIdx].intensity = 8 + Math.sin(elapsedTime * 1.5) * 2;
  }

  const cyanIdx = lightsArr.findIndex((l) => l.isPointLight && l.color.getHex() === 0x00d4ff);
  if (cyanIdx !== -1) {
    lightsArr[cyanIdx].intensity = 6 + Math.sin(elapsedTime * 1.2 + 1) * 1.5;
  }
}
