import { useState } from 'react';
import { motion } from 'framer-motion';

const LIGHT_MODES = [
  { id: 'neon',      label: 'Neon',      icon: '◈', desc: 'Moody accent'   },
  { id: 'spotlight', label: 'Stage',     icon: '◉', desc: 'Dramatic spot'  },
  { id: 'workshop',  label: 'Workshop',  icon: '◎', desc: 'Flat white'     },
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

const GarageToolbar = ({ api, isLoaded, turntableActive = false, className = '' }) => {
  const [activeLightMode, setActiveLightMode] = useState('neon');
  const [activePaint, setActivePaint] = useState('factory');
  const [factoryHex, setFactoryHex] = useState(null);

  if (!isLoaded) return null;

  const handleTurntable = () => api.current?.toggleTurntable?.();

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

      {/* ── Turntable ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">Turntable</p>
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
