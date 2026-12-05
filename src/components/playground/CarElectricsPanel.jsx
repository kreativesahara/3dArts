import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/* ─────────────────────────────────────────────────────────────
   Electrics switch panel: indicators, hazards, lights, doors.
   Mirrors the scene's electrical state (so keyboard presses,
   self-cancelling indicators and auto-closing doors show here
   too) and shows each control's key.
   ───────────────────────────────────────────────────────────── */

const LIGHT_LABEL = { off: 'Off', parking: 'Park', low: 'Low', high: 'High' };

const Arrow = ({ dir }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {dir === 'left' ? <path d="M3 12 11 4v5h10v6H11v5z" /> : <path d="M21 12 13 4v5H3v6h10v5z" />}
  </svg>
);

const Hazard = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 22 20H2z" />
    <path d="M12 9.5 16.5 17h-9z" strokeWidth="1.6" />
  </svg>
);

const Headlamp = ({ mode }) => (
  <svg width="18" height="16" viewBox="0 0 28 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 4C6 4 3 8 3 12s3 8 9 8c2 0 3-3 3-8s-1-8-3-8z" fill={mode === 'off' ? 'none' : 'currentColor'} fillOpacity="0.25" />
    {mode !== 'off' &&
      (mode === 'high' ? (
        <>
          <path d="M18 6h8M18 10h8M18 14h8M18 18h8" />
        </>
      ) : (
        <>
          <path d="M18 8l7 2M18 12l7 2M18 16l7 2" />
        </>
      ))}
  </svg>
);

const Door = ({ open, side }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"
    style={{ transform: side === 'right' ? 'scaleX(-1)' : undefined }}>
    <path d="M4 20V8l6-5h10v17z" />
    {open ? <path d="M10 3v17" strokeDasharray="2 2" /> : <path d="M15 12h2" />}
  </svg>
);

const Key = ({ children }) => (
  <kbd className="hidden md:inline-block min-w-[1.1rem] px-1 rounded border border-white/15 bg-white/5 font-mono text-[9px] leading-[1rem] text-white/50 text-center">
    {children}
  </kbd>
);

const Switch = ({ pressed, onClick, label, keyHint, tone = 'default', glow = false, children, wide = false }) => {
  const tones = {
    default: 'text-white',
    green: 'text-emerald-400',
    red: 'text-red-400',
    blue: 'text-sky-300',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={`${label} (key ${keyHint})`}
      title={`${label} — ${keyHint}`}
      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-1.5 transition
        ${wide ? 'min-w-[3.6rem]' : 'min-w-[2.75rem]'}
        ${pressed ? 'bg-white/10 border-white/25' : 'bg-black/40 border-white/10 hover:bg-white/5'}`}
    >
      <span
        className={`transition-[color,filter] duration-75 ${glow ? tones[tone] : pressed ? 'text-white' : 'text-white/45'}`}
        style={glow ? { filter: 'drop-shadow(0 0 6px currentColor)' } : undefined}
      >
        {children}
      </span>
      <Key>{keyHint}</Key>
    </button>
  );
};

/* `raised`: lift above the drive HUD on narrow screens, where the
   bottom corners are already taken (HUD / Studio toggle). */
const CarElectricsPanel = ({ isLoaded, api, raised = false }) => {
  const [s, setS] = useState(null);

  useEffect(() => {
    if (!isLoaded) return undefined;
    return api.current.subscribeElectrics(setS);
  }, [api, isLoaded]);

  const flashing = (side) => s?.blinkOn && (s.hazard || s.indicator === side);

  return (
    <AnimatePresence>
      {isLoaded && s && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.6, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute right-3 lg:right-6 lg:bottom-6 z-40 pointer-events-auto select-none
            ${raised ? 'bottom-[13.5rem]' : 'bottom-20'}`}
          role="group"
          aria-label="Car electrics"
        >
          <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.6)]">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-white/40">Electrics</span>
              <span className="flex gap-1.5 font-mono text-[9px] font-bold">
                <span className={`px-1 rounded ${s.brake ? 'bg-red-500/80 text-white' : 'text-white/20'}`}>BRAKE</span>
                <span className={`px-1 rounded ${s.reverse ? 'bg-white/85 text-black' : 'text-white/20'}`}>REV</span>
              </span>
            </div>
            <div className="flex gap-1.5">
              <Switch
                label="Left indicator"
                keyHint="Q"
                pressed={s.indicator === 'left'}
                glow={flashing('left')}
                tone="green"
                onClick={() => api.current.toggleIndicator('left')}
              >
                <Arrow dir="left" />
              </Switch>
              <Switch
                label="Hazard lights"
                keyHint="H"
                pressed={s.hazard}
                glow={s.hazard && s.blinkOn}
                tone="red"
                onClick={() => api.current.toggleHazard()}
              >
                <Hazard />
              </Switch>
              <Switch
                label="Right indicator"
                keyHint="E"
                pressed={s.indicator === 'right'}
                glow={flashing('right')}
                tone="green"
                onClick={() => api.current.toggleIndicator('right')}
              >
                <Arrow dir="right" />
              </Switch>

              <div className="w-px bg-white/10 mx-0.5" />

              <Switch
                label={`Lights: ${LIGHT_LABEL[s.lights]} (click to cycle)`}
                keyHint="L"
                pressed={s.lights !== 'off'}
                glow={s.lights === 'low' || s.lights === 'high'}
                tone={s.lights === 'high' ? 'blue' : 'green'}
                wide
                onClick={() => api.current.cycleLights()}
              >
                <span className="flex items-center gap-1">
                  <Headlamp mode={s.lights} />
                  <span className="font-mono text-[9px] font-bold uppercase">{LIGHT_LABEL[s.lights]}</span>
                </span>
              </Switch>

              <div className="w-px bg-white/10 mx-0.5" />

              {['left', 'right'].map((side) =>
                s.hasDoors[side] ? (
                  <Switch
                    key={side}
                    label={`${side === 'left' ? 'Left' : 'Right'} door ${s.doors[side] ? 'open' : 'closed'}`}
                    keyHint={side === 'left' ? 'Z' : 'C'}
                    pressed={s.doors[side]}
                    onClick={() => api.current.toggleDoor(side)}
                  >
                    <span className="flex items-center gap-0.5">
                      <Door open={s.doors[side]} side={side} />
                      <span className="font-mono text-[9px] font-bold">{side === 'left' ? 'L' : 'R'}</span>
                    </span>
                  </Switch>
                ) : null
              )}
              {s.hasPanels?.bonnet && (
                <Switch
                  label={`Hood / bonnet ${s.panels?.bonnet ? 'open' : 'closed'}`}
                  keyHint="B"
                  pressed={!!s.panels?.bonnet}
                  onClick={() => api.current.togglePanel?.('bonnet')}
                >
                  <span className="font-mono text-[9px] font-bold tracking-tight">HOOD</span>
                </Switch>
              )}
              {s.hasPanels?.rearHatch && (
                <Switch
                  label={`Rear hatch ${s.panels?.rearHatch ? 'open' : 'closed'}`}
                  keyHint="T"
                  pressed={!!s.panels?.rearHatch}
                  onClick={() => api.current.togglePanel?.('rearHatch')}
                >
                  <span className="font-mono text-[9px] font-bold tracking-tight">HATCH</span>
                </Switch>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default CarElectricsPanel;
