import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ENGINE } from '../../three/playground/engineModel';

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

const Gauge = ({ value, arcColor, needleAngle, needleSpring, topLabel, bottomLabel }) => (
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
        transition={needleSpring || { type: 'spring', stiffness: 180, damping: 22 }}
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

const LIMITER = 8000;
const REDLINE = 7500;
// Shift lights: thresholds for each LED, the last ones are "shift now".
const SHIFT_LEDS = [
  { at: 5600, color: '#22c55e' },
  { at: 6200, color: '#22c55e' },
  { at: 6700, color: '#facc15' },
  { at: 7100, color: '#facc15' },
  { at: 7450, color: '#ef4444' },
];

const ShiftLights = ({ rpm }) => {
  const flash = rpm >= 7800; // on the limiter: everything blinks
  return (
    <div className="flex gap-1 justify-center" aria-hidden="true">
      {SHIFT_LEDS.map(({ at, color }) => {
        const on = rpm >= at;
        return (
          <span
            key={at}
            className={`w-2 h-2 rounded-full transition-opacity duration-75 ${flash ? 'animate-pulse' : ''}`}
            style={{
              background: on ? (flash ? '#60a5fa' : color) : 'rgba(255,255,255,0.08)',
              boxShadow: on ? `0 0 6px ${flash ? '#60a5fa' : color}` : 'none',
            }}
          />
        );
      })}
    </div>
  );
};

/* Dashboard telltales: indicator arrows flash with the relay,
   green lamp for dipped beam, blue for main beam. */
const Telltale = ({ on, color, children, label }) => (
  <span
    aria-hidden={!on}
    aria-label={on ? label : undefined}
    className="transition-opacity duration-75"
    style={{ color, opacity: on ? 1 : 0.12, filter: on ? `drop-shadow(0 0 4px ${color})` : 'none' }}
  >
    {children}
  </span>
);
const TellArrow = ({ dir }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {dir === 'left' ? <path d="M2 12 12 3v6h10v6H12v6z" /> : <path d="M22 12 12 3v6H2v6h10v6z" />}
  </svg>
);
const TellBeam = () => (
  <svg width="14" height="12" viewBox="0 0 28 24" fill="currentColor" aria-hidden="true">
    <path d="M12 4C6 4 3 8 3 12s3 8 9 8c2 0 3-3 3-8s-1-8-3-8z" />
    <path d="M18 6h8M18 10h8M18 14h8M18 18h8" stroke="currentColor" strokeWidth="2.5" />
  </svg>
);

const SoundIcon = ({ on }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H2v6h4l5 4V5z" />
    {on ? (
      <>
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M19 5a10 10 0 0 1 0 14" />
      </>
    ) : (
      <>
        <path d="m22 9-6 6" />
        <path d="m16 9 6 6" />
      </>
    )}
  </svg>
);

/* Subscribes to the scene's telemetry directly so only the HUD
   re-renders while driving (not the whole Playground tree). The
   tachometer reads the same engine the sound is made from, so the
   needle drops on every gear change exactly when you hear it. */
const PlaygroundHUD = ({ isLoaded, api }) => {
  const [telemetry, setTelemetry] = useState({ speedRatio: 0, rpm: 0, gear: '–', jetState: '' });
  const [soundOn, setSoundOn] = useState(() => api.current.getSoundEnabled());
  const [revving, setRevving] = useState(false);
  const [bayOpen, setBayOpen] = useState(true);
  const [drivePad, setDrivePad] = useState({ forward: false, back: false, left: false, right: false });
  const soundSupported = api.current.soundSupported;
  const [elec, setElec] = useState(null);

  useEffect(() => {
    if (!isLoaded) return undefined;
    return api.current.subscribeElectrics(setElec);
  }, [api, isLoaded]);
  const blink = (side) => !!elec?.blinkOn && (elec.hazard || elec.indicator === side);

  useEffect(() => {
    if (!isLoaded) return undefined;
    return api.current.subscribeTelemetry(setTelemetry);
  }, [api, isLoaded]);

  useEffect(() => {
    if (!isLoaded) return undefined;
    return api.current.subscribeBayDoor?.(setBayOpen);
  }, [api, isLoaded]);

  // Never leave throttle or virtual drive keys pinned if the HUD unmounts mid-input.
  useEffect(() => () => {
    api.current.setRev(false);
    api.current.setDriveInput?.({ forward: false, back: false, left: false, right: false });
  }, [api]);

  const holdDrive = (key, on) => (e) => {
    if (on) e.currentTarget.setPointerCapture?.(e.pointerId);
    api.current.setDriveInput?.({ [key]: on });
    setDrivePad((prev) => (prev[key] === on ? prev : { ...prev, [key]: on }));
  };

  const toggleSound = () => {
    const next = !soundOn;
    api.current.setSoundEnabled(next);
    setSoundOn(next);
  };
  const rev = (on) => (e) => {
    if (on) e.currentTarget.setPointerCapture?.(e.pointerId);
    api.current.setRev(on);
    setRevving(on);
  };

  const { speedRatio, rpm, gear, jetState } = telemetry;
  const displayMph = Math.round(speedRatio * ENGINE.maxMph);
  const rpmRatio = Math.min(1, rpm / LIMITER);
  const speedNeedle = -135 + speedRatio * 270;
  const rpmNeedle = -135 + rpmRatio * 270;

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
          <div className="flex items-end gap-3">
            {/* Glass card */}
            <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl px-4 py-3 shadow-[0_10px_30px_rgba(0,0,0,0.6)]">
              <div className="flex items-center justify-between gap-2 mb-1">
                <Telltale on={blink('left')} color="#22c55e" label="Left indicator">
                  <TellArrow dir="left" />
                </Telltale>
                <ShiftLights rpm={rpm} />
                <span className="flex items-center gap-1.5">
                  <Telltale on={elec?.lights === 'low'} color="#22c55e" label="Dipped beam">
                    <TellBeam />
                  </Telltale>
                  <Telltale on={elec?.lights === 'high'} color="#38bdf8" label="Main beam">
                    <TellBeam />
                  </Telltale>
                  <Telltale on={blink('right')} color="#22c55e" label="Right indicator">
                    <TellArrow dir="right" />
                  </Telltale>
                </span>
              </div>
              <div className="flex items-center gap-4">
                {/* RPM */}
                <Gauge
                  value={rpmRatio}
                  arcColor={rpm > REDLINE ? '#ff4444' : '#6c63ff'}
                  needleAngle={rpmNeedle}
                  needleSpring={{ type: 'spring', stiffness: 420, damping: 30 }}
                  topLabel={`${(rpm / 1000).toFixed(1)}k`}
                  bottomLabel="RPM"
                />

                <div className="w-px self-stretch bg-white/10 flex-shrink-0" />

                {/* Digital readout + gear */}
                <div className="flex flex-col items-center justify-center w-16">
                  <span
                    className={`font-mono text-[10px] font-bold leading-none whitespace-nowrap px-1.5 py-0.5 rounded border mb-1.5 transition-colors
                      ${jetState === 'surge'
                        ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.55)]'
                        : jetState === 'lag'
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 animate-pulse'
                          : 'border-white/15 text-accent-secondary'}`}
                    aria-label={`Gear ${gear}`}
                  >
                    {gear}
                    {jetState === 'lag' ? ' · LAG' : jetState === 'surge' ? ' · JET' : ''}
                  </span>
                  <span className="font-mono text-4xl font-bold text-white leading-none tabular-nums">
                    {displayMph}
                  </span>
                  <span className="font-mono text-[9px] text-white/40 uppercase tracking-[0.2em] mt-1">
                    mph
                  </span>
                </div>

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
            </div>

            {/* Engine & hangar controls */}
            <div className="flex flex-col gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => api.current.toggleBayDoor?.()}
                aria-pressed={bayOpen}
                aria-label={`${bayOpen ? 'Close' : 'Open'} hangar bay door (key G)`}
                title={`${bayOpen ? 'Close' : 'Open'} hangar bay door (G)`}
                className={`flex flex-col items-center justify-center w-11 h-11 rounded-xl border backdrop-blur-xl transition font-mono text-[8px] font-bold leading-tight tracking-wider
                  ${bayOpen
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30'
                    : 'bg-amber-500/20 border-amber-400/40 text-amber-200 hover:bg-amber-500/30'}`}
              >
                <span>BAY</span>
                <span className="text-[7px] opacity-80">{bayOpen ? 'OPEN' : 'SHUT'}</span>
              </button>
              <button
                type="button"
                onClick={() => api.current.resetCar()}
                aria-label="Return car to hangar (key R)"
                title="Return to hangar (R)"
                className="flex items-center justify-center w-11 h-11 rounded-xl border bg-black/65 border-white/15 text-white/80 hover:text-white hover:bg-white/10 backdrop-blur-xl transition font-mono text-[9px] font-bold tracking-wider"
              >
                BASE
              </button>
              {soundSupported && (
                <button
                  type="button"
                  onClick={toggleSound}
                  aria-pressed={soundOn}
                  aria-label={soundOn ? 'Mute engine sound' : 'Unmute engine sound'}
                  title={soundOn ? 'Mute engine' : 'Unmute engine'}
                  className={`flex items-center justify-center w-11 h-11 rounded-xl border backdrop-blur-xl transition
                    ${soundOn ? 'bg-black/65 border-white/15 text-white' : 'bg-black/40 border-white/10 text-white/40'}`}
                >
                  <SoundIcon on={soundOn} />
                </button>
              )}
              <button
                type="button"
                onPointerDown={rev(true)}
                onPointerUp={rev(false)}
                onPointerCancel={rev(false)}
                onLostPointerCapture={rev(false)}
                onContextMenu={(e) => e.preventDefault()}
                aria-pressed={revving}
                aria-label="Hold to rev the engine (or hold Space)"
                title="Hold to rev (Space)"
                className={`w-11 h-11 rounded-xl border font-mono text-[10px] font-bold tracking-wider backdrop-blur-xl transition touch-none
                  ${revving
                    ? 'bg-red-500/80 border-red-300/60 text-white shadow-[0_0_18px_rgba(239,68,68,0.6)] scale-95'
                    : 'bg-black/65 border-white/15 text-white/80 hover:text-white'}`}
              >
                REV
              </button>
            </div>

            {/* On-screen drive pad (hold to drive/steer on touch or mouse) */}
            <div className="grid grid-cols-3 gap-1 pointer-events-auto" role="group" aria-label="On-screen driving controls">
              <span />
              {[
                { key: 'forward', glyph: '▲', label: 'Drive forward (W)' },
              ].map(({ key, glyph, label }) => (
                <button
                  key={key}
                  type="button"
                  onPointerDown={holdDrive(key, true)}
                  onPointerUp={holdDrive(key, false)}
                  onPointerCancel={holdDrive(key, false)}
                  onLostPointerCapture={holdDrive(key, false)}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-pressed={drivePad[key]}
                  aria-label={label}
                  title={label}
                  className={`w-9 h-9 rounded-lg border font-mono text-xs backdrop-blur-xl transition touch-none
                    ${drivePad[key] ? 'bg-white text-black border-white' : 'bg-black/65 border-white/15 text-white/80 hover:text-white'}`}
                >
                  {glyph}
                </button>
              ))}
              <span />
              {[
                { key: 'left', glyph: '◄', label: 'Steer left (A)' },
                { key: 'back', glyph: '▼', label: 'Brake / reverse (S)' },
                { key: 'right', glyph: '►', label: 'Steer right (D)' },
              ].map(({ key, glyph, label }) => (
                <button
                  key={key}
                  type="button"
                  onPointerDown={holdDrive(key, true)}
                  onPointerUp={holdDrive(key, false)}
                  onPointerCancel={holdDrive(key, false)}
                  onLostPointerCapture={holdDrive(key, false)}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-pressed={drivePad[key]}
                  aria-label={label}
                  title={label}
                  className={`w-9 h-9 rounded-lg border font-mono text-xs backdrop-blur-xl transition touch-none
                    ${drivePad[key] ? 'bg-white text-black border-white' : 'bg-black/65 border-white/15 text-white/80 hover:text-white'}`}
                >
                  {glyph}
                </button>
              ))}
            </div>
          </div>

          {/* Hint strip */}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-white/25 font-mono px-1">
            <span>W / ↑ throttle</span>
            <span>·</span>
            <span>S / ↓ brake · reverse</span>
            <span>·</span>
            <span>A D steer</span>
            <span>·</span>
            <span>SPACE rev</span>
            <span>·</span>
            <span>Q E indicators · H hazards · L lights · Z C doors · B hood · T hatch · G bay · R hangar</span>
            <span className="hidden md:inline">·</span>
            <span className="hidden md:inline">🖱 Drag to orbit</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundHUD;
