import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/* speedRatio: 0.0 → 1.0 (proportion of maxSpeed) */
const PlaygroundHUD = ({ isLoaded, speedRatio = 0 }) => {
  // Convert 0-1 ratio to 0-188 mph display, needle sweeps -135° → +135°
  const displayMph = Math.round(speedRatio * 188);
  const needleAngle = -135 + speedRatio * 270;

  // RPM: fake it by running faster near redline at high speeds
  const rpmRatio = Math.pow(speedRatio, 0.7);
  const displayRpm = Math.round(rpmRatio * 8000);

  return (
    <AnimatePresence>
      {isLoaded && (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-6 left-1/2 z-20 pointer-events-none select-none flex flex-col items-center gap-3"
          style={{ transform: 'translateX(calc(-50% - 120px))' }}
        >
          {/* ── Speedometer cluster ── */}
          <div className="flex items-end gap-6">

            {/* RPM gauge */}
            <div className="flex flex-col items-center gap-1">
              <svg width="80" height="52" viewBox="0 0 80 52">
                {/* Arc background */}
                <path d="M 8 48 A 36 36 0 0 1 72 48" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" strokeLinecap="round" />
                {/* Arc fill */}
                <motion.path
                  d="M 8 48 A 36 36 0 0 1 72 48"
                  fill="none"
                  stroke={rpmRatio > 0.85 ? '#ff4444' : '#6c63ff'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="113"
                  animate={{ strokeDashoffset: 113 - rpmRatio * 113 }}
                  transition={{ duration: 0.15 }}
                />
                {/* Needle */}
                <motion.line
                  x1="40" y1="48" x2="40" y2="18"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  style={{ transformOrigin: '40px 48px' }}
                  animate={{ rotate: -135 + rpmRatio * 270 }}
                  transition={{ duration: 0.12 }}
                />
                <circle cx="40" cy="48" r="3" fill="white" />
              </svg>
              <span className="font-mono text-[9px] text-white/40 uppercase tracking-widest">
                {(displayRpm / 1000).toFixed(1)}k rpm
              </span>
            </div>

            {/* Centre digital readout */}
            <div className="flex flex-col items-center pb-1">
              <motion.span
                className="font-mono text-3xl font-bold text-white leading-none tabular-nums"
                animate={{ opacity: 1 }}
              >
                {displayMph}
              </motion.span>
              <span className="font-mono text-[9px] text-white/40 uppercase tracking-widest mt-0.5">mph</span>
            </div>

            {/* Speed gauge (mirror of RPM) */}
            <div className="flex flex-col items-center gap-1">
              <svg width="80" height="52" viewBox="0 0 80 52">
                <path d="M 8 48 A 36 36 0 0 1 72 48" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" strokeLinecap="round" />
                <motion.path
                  d="M 8 48 A 36 36 0 0 1 72 48"
                  fill="none"
                  stroke="#00d4ff"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="113"
                  animate={{ strokeDashoffset: 113 - speedRatio * 113 }}
                  transition={{ duration: 0.15 }}
                />
                <motion.line
                  x1="40" y1="48" x2="40" y2="18"
                  stroke="white"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  style={{ transformOrigin: '40px 48px' }}
                  animate={{ rotate: needleAngle }}
                  transition={{ duration: 0.12 }}
                />
                <circle cx="40" cy="48" r="3" fill="white" />
              </svg>
              <span className="font-mono text-[9px] text-white/40 uppercase tracking-widest">
                speed
              </span>
            </div>
          </div>

          {/* ── Controls hint strip ── */}
          <div className="flex items-center gap-4 text-xs text-text-secondary/50 bg-bg-primary/40 backdrop-blur-md rounded-full px-5 py-2 border border-border-color/20 flex-wrap justify-center">
            <span className="text-accent-secondary font-bold">⌨ WASD Drive</span>
            <span className="w-px h-3 bg-border-color/30 hidden md:block" />
            <span>🖱 Orbit</span>
            <span className="w-px h-3 bg-border-color/30 hidden md:block" />
            <span>⚙ Scroll Zoom</span>
            <span className="w-px h-3 bg-border-color/30 hidden md:block" />
            <span>⇧ + Drag Pan</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundHUD;
