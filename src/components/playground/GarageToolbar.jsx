import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { BODY_WRAP_STYLES, PAINT_FINISHES } from '../../three/playground/paintFinishes';

const LIGHT_MODES = [
  { id: 'neon',      label: 'Neon',      icon: '◈', desc: 'Moody accent'       },
  { id: 'spotlight', label: 'Stage',     icon: '◉', desc: 'Dramatic spot'      },
  { id: 'workshop',  label: 'Workshop',  icon: '◎', desc: 'Flat white'         },
  { id: 'studio',    label: 'Studio',    icon: '◐', desc: 'Neutral soft light' },
];

const PLATFORM_MODES = [
  { id: 'off',    label: 'Floor'     },
  { id: 'plinth', label: 'Turntable' },
  { id: 'lift',   label: 'Lift'      },
];

// Factory-style GT paint options (hex is the sRGB swatch colour).
const PAINTS = [
  { id: 'factory', label: 'Factory',      hex: null },
  { id: 'red',     label: 'Guards Red',   hex: 0xb5121b },
  { id: 'yellow',  label: 'Racing Yellow', hex: 0xf2c400 },
  { id: 'green',   label: 'Python Green', hex: 0x3fa34d },
  { id: 'blue',    label: 'Shark Blue',   hex: 0x1f6fd1 },
  { id: 'silver',  label: 'GT Silver',    hex: 0xa7abb0 },
  { id: 'black',   label: 'Jet Black',    hex: 0x111214 },
];

const toCss = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

const GarageToolbar = ({ api, isLoaded, buildState = null, turntableActive = false, className = '' }) => {
  const [activeLightMode, setActiveLightMode] = useState('neon');
  const [activePaint, setActivePaint] = useState('factory');
  const [activeFinish, setActiveFinish] = useState('gloss');
  const [activeWrapStyle, setActiveWrapStyle] = useState('stripes');
  const [activePlatform, setActivePlatform] = useState('off');
  const [plateInput, setPlateInput] = useState('GT4 RS');
  const [factoryHex, setFactoryHex] = useState(null);

  useEffect(() => {
    if (!buildState) return;
    if (buildState.finish) setActiveFinish(buildState.finish);
    if (buildState.wrapStyle) setActiveWrapStyle(buildState.wrapStyle);
    if (buildState.platformMode) setActivePlatform(buildState.platformMode);
    if (buildState.plateText) setPlateInput(buildState.plateText);
    if (buildState.paintHex === null) setActivePaint('factory');
    else if (typeof buildState.paintHex === 'number') {
      const match = PAINTS.find((p) => p.hex === buildState.paintHex);
      if (match) setActivePaint(match.id);
    }
  }, [buildState]);

  if (!isLoaded) return null;

  const handleTurntable = () => api.current?.toggleTurntable?.();

  const handlePlatform = (mode) => {
    setActivePlatform(mode);
    api.current?.setPlatformMode?.(mode);
  };

  const handleLightMode = (id) => {
    setActiveLightMode(id);
    api.current?.setLightingMode?.(id);
  };

  const handlePaint = (paint) => {
    // Remember the model's own colour the first time we repaint.
    let original = factoryHex;
    if (original === null) {
      original = api.current?.getCarColor?.() ?? null;
      setFactoryHex(original);
    }
    const hex = paint.hex ?? original;
    if (hex !== null) api.current?.setCarColor?.(hex);
    setActivePaint(paint.id);
  };

  const handleFinish = (id) => {
    setActiveFinish(id);
    api.current?.setCarFinish?.(id);
  };

  const handleWrapStyle = (id) => {
    setActiveWrapStyle(id);
    setActiveFinish('wrap');
    api.current?.setWrapStyle?.(id);
  };

  const handlePlateChange = (e) => {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 10);
    setPlateInput(val);
    api.current?.setPlateText?.(val);
  };

  const handleScreenshot = () => {
    api.current?.takeScreenshot?.();
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, delay: 0.6, ease: [0.16, 1, 0.3, 1] }}
      className={`flex flex-col gap-3 pointer-events-auto select-none ${className}`}
    >

      {/* ── Turntable & Platform ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">Turntable & Lift</p>
        <button
          onClick={handleTurntable}
          aria-pressed={turntableActive}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all duration-300
            ${turntableActive
              ? 'bg-white text-black font-semibold shadow-[0_0_14px_rgba(255,255,255,0.3)]'
              : 'text-white/70 hover:bg-white/10 hover:text-white'
            }`}
        >
          <span className={`text-base transition-transform duration-700 ${turntableActive ? 'animate-spin-slow' : ''}`}>
            ⟳
          </span>
          {turntableActive ? 'Stop Rotate' : '360° Rotate'}
        </button>
        <div className="grid grid-cols-3 gap-1 mt-2" role="radiogroup" aria-label="Car platform">
          {PLATFORM_MODES.map((pm) => {
            const active = activePlatform === pm.id;
            return (
              <button
                key={pm.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handlePlatform(pm.id)}
                className={`py-1 rounded-lg font-mono text-[10px] transition border
                  ${active
                    ? 'bg-white text-black border-white font-semibold'
                    : 'bg-white/5 border-white/10 text-white/70 hover:text-white'}`}
              >
                {pm.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Lighting ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">Lighting</p>
        <div className="flex flex-col gap-1">
          {LIGHT_MODES.map((m) => {
            const isActive = activeLightMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => handleLightMode(m.id)}
                aria-pressed={isActive}
                title={m.desc}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all duration-300
                  ${isActive
                    ? 'bg-white text-black font-semibold'
                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
              >
                <span className="text-xs">{m.icon}</span>
                <span className="flex-1 text-left">{m.label}</span>
                {isActive && <span className="w-1.5 h-1.5 rounded-full bg-black flex-shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Paint ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">
          Paint · <span className="text-white/70">{PAINTS.find((p) => p.id === activePaint)?.label}</span>
        </p>
        <div className="grid grid-cols-7 gap-1.5 px-1" role="radiogroup" aria-label="Paint colour">
          {PAINTS.map((p) => {
            const isActive = activePaint === p.id;
            return (
              <button
                key={p.id}
                role="radio"
                aria-checked={isActive}
                aria-label={p.label}
                title={p.label}
                onClick={() => handlePaint(p)}
                className={`w-6 h-6 rounded-full border transition-all duration-300 hover:scale-110
                  ${isActive ? 'border-white ring-2 ring-white/40 scale-110' : 'border-white/20'}`}
                style={{
                  background: p.hex === null
                    ? 'conic-gradient(from 45deg, #b5121b, #f2c400, #3fa34d, #1f6fd1, #b5121b)'
                    : toCss(p.hex),
                }}
              />
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-1 mt-2.5">
          {PAINT_FINISHES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handleFinish(f.id)}
              aria-pressed={activeFinish === f.id}
              className={`py-1 px-1 rounded-lg font-mono text-[9.5px] truncate transition border
                ${activeFinish === f.id
                  ? 'bg-white text-black border-white font-semibold'
                  : 'bg-white/5 border-white/10 text-white/70 hover:text-white'}`}
            >
              {f.label === 'Metallic Flake' ? 'Flake' : f.label === 'Body Wrap' ? 'Wraps' : f.label}
            </button>
          ))}
        </div>
        {activeFinish === 'wrap' && (
          <div className="grid grid-cols-2 gap-1 mt-1.5 pt-1.5 border-t border-white/10">
            {BODY_WRAP_STYLES.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => handleWrapStyle(w.id)}
                aria-pressed={activeWrapStyle === w.id}
                className={`py-1 px-1.5 rounded-lg font-mono text-[9.5px] truncate transition border
                  ${activeWrapStyle === w.id
                    ? 'bg-accent-secondary/25 border-accent-secondary/60 text-cyan-200 font-semibold'
                    : 'bg-white/[0.04] border-white/10 text-white/65 hover:text-white'}`}
              >
                {w.label}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center gap-2">
          <label htmlFor="custom-plate-input" className="text-white/40 text-[9px] font-mono uppercase">
            Plate
          </label>
          <input
            id="custom-plate-input"
            type="text"
            value={plateInput}
            onChange={handlePlateChange}
            maxLength={10}
            placeholder="GT4 RS"
            className="flex-1 min-w-0 bg-white/5 border border-white/15 rounded-lg px-2 py-1 font-mono text-[11px] text-white uppercase tracking-wider focus:outline-none focus:border-accent-secondary"
          />
        </div>
      </div>

      {/* ── Screenshot ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">Capture</p>
        <button
          onClick={handleScreenshot}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-white/70 hover:bg-white/10 hover:text-white transition-all duration-300 active:scale-95"
        >
          <span className="text-base">⬡</span>
          Save PNG
        </button>
      </div>

    </motion.div>
  );
};

export default GarageToolbar;
