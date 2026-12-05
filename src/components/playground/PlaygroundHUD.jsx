import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/* ── Shared arc gauge ──────────────────────────────────────────
   Geometry (all values in viewBox units):
   - Circle centre: (40, 50), radius: 32
   - 7 o'clock start : (17.4, 72.6)
   - 5 o'clock end   : (62.6, 72.6)
   - Sweep            : 270°  (counter-clockwise in SVG coords)
   - Arc length       : 32 × 270 × π/180 ≈ 151
   - Needle pivots from centre (40, 50), points up at rest,
     then rotated by  −135 + value × 270  degrees.
──────────────────────────────────────────────────────────────── */
const ARC = 'M 17.4 72.6 A 32 32 0 1 0 62.6 72.6'; // large-arc=1, sweep=0
const ARC_LEN = 151;
const CX = 40, CY = 50; // arc / needle pivot centre

const Gauge = ({ value, arcColor, needleAngle, topLabel, bottomLabel }) => (
  <div className="flex flex-col items-center gap-0">
    <span className="font-mono text-[9px] text-white/30 uppercase tracking-widest mb-0.5">
      {topLabel}
    </span>
    <svg width="80" height="74" viewBox="0 0 80 76">
      {/* Track */}
      <path
        d={ARC}
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      {/* Filled arc */}
      <motion.path
        d={ARC}
        fill="none"
        stroke={arcColor}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={ARC_LEN}
        animate={{ strokeDashoffset: ARC_LEN - value * ARC_LEN }}
        transition={{ duration: 0.1 }}
      />
      {/* Tick marks at 7, 9, 12, 3, 5 o'clock */}
      {[-135, -90, 0, 90, 135].map((deg) => {
        const rad = (deg - 90) * (Math.PI / 180);
        const x1c = CX + 32 * Math.cos(rad);
        const y1c = CY + 32 * Math.sin(rad);
        const x2c = CX + 26 * Math.cos(rad);
        const y2c = CY + 26 * Math.sin(rad);
        return (
          <line
            key={deg}
            x1={x1c} y1={y1c} x2={x2c} y2={y2c}
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="1"
            strokeLinecap="round"
          />
        );
      })}
      {/* Needle — pivots from circle centre (CX, CY) */}
      <motion.line
        x1={CX}
        y1={CY}
        x2={CX}
        y2={CY - 28}          /* tip is 28px above centre, inside the arc track */
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
        style={{ transformOrigin: `${CX}px ${CY}px` }}
        animate={{ rotate: needleAngle }}
        transition={{ type: 'spring', stiffness: 180, damping: 22 }}
      />
      {/* Centre pivot cap */}
      <circle cx={CX} cy={CY} r="4" fill="white" />
      <circle cx={CX} cy={CY} r="2" fill="#111" />
    </svg>
    <span className="font-mono text-[9px] text-white/30 uppercase tracking-widest -mt-1">
      {bottomLabel}
    </span>
  </div>
);

/* Subscribes to the scene's speed directly so only the HUD re-renders
   while driving (not the whole Playground tree every frame). */
const PlaygroundHUD = ({ isLoaded, api }) => {
  const [speedRatio, setSpeedRatio] = useState(0);

  useEffect(() => {
    if (!isLoaded) return undefined;
    return api.current.subscribeSpeed(setSpeedRatio);
  }, [api, isLoaded]);

  const displayMph = Math.round(speedRatio * 188);
  const rpmRatio   = Math.pow(speedRatio, 0.7);
  const displayRpm = Math.round(rpmRatio * 8000);

  const speedNeedle = -135 + speedRatio * 270;
  const rpmNeedle   = -135 + rpmRatio   * 270;

  return (
    <AnimatePresence>
      {isLoaded && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.7, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-6 left-6 z-20 pointer-events-none select-none"
        >
          {/* Glass card */}
          <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.6)] flex items-center gap-4">

            {/* RPM */}
            <Gauge
              value={rpmRatio}
              arcColor={rpmRatio > 0.85 ? '#ff4444' : '#6c63ff'}
              needleAngle={rpmNeedle}
              topLabel={`${(displayRpm / 1000).toFixed(1)}k`}
              bottomLabel="RPM"
            />

            {/* Divider */}
            <div className="w-px self-stretch bg-white/10 flex-shrink-0" />

            {/* Digital readout */}
            <div className="flex flex-col items-center justify-center w-14">
              <motion.span
                className="font-mono text-4xl font-bold text-white leading-none tabular-nums"
              >
                {displayMph}
              </motion.span>
              <span className="font-mono text-[9px] text-white/40 uppercase tracking-[0.2em] mt-1">
                mph
              </span>
            </div>

            {/* Divider */}
            <div className="w-px self-stretch bg-white/10 flex-shrink-0" />

            {/* Speed */}
            <Gauge
              value={speedRatio}
              arcColor="#00d4ff"
              needleAngle={speedNeedle}
              topLabel={`${displayMph}`}
              bottomLabel="SPEED"
            />
          </div>

          {/* Hint strip */}
          <div className="mt-2 flex items-center gap-3 text-[10px] text-white/25 font-mono px-1">
            <span>⌨ WASD / Arrows</span>
            <span>·</span>
            <span>🖱 Drag to orbit</span>
            <span>·</span>
            <span>Scroll to zoom</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundHUD;
