import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const LIGHT_MODES = [
  { id: 'neon',      label: 'Neon',      icon: '◈', desc: 'Moody accent'   },
  { id: 'spotlight', label: 'Stage',     icon: '◉', desc: 'Dramatic spot'  },
  { id: 'workshop',  label: 'Workshop',  icon: '◎', desc: 'Flat white'     },
];

const GarageToolbar = ({ api, isLoaded, className = '' }) => {
  const [turntableActive, setTurntableActive] = useState(false);
  const [activeLightMode, setActiveLightMode] = useState('neon');

  if (!isLoaded) return null;

  const handleTurntable = () => {
    const next = !turntableActive;
    setTurntableActive(next);
    api.current?.toggleTurntable?.();
  };

  const handleLightMode = (id) => {
    setActiveLightMode(id);
    api.current?.setLightingMode?.(id);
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

      {/* ── Camera view buttons (existing PlaygroundControls merged here visually below) ── */}

      {/* ── Turntable ── */}
      <div className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
        <p className="text-white/40 text-[9px] font-mono uppercase tracking-widest mb-2 px-1">Turntable</p>
        <button
          onClick={handleTurntable}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition-all duration-300
            ${turntableActive
              ? 'bg-white text-black font-semibold shadow-[0_0_14px_rgba(255,255,255,0.3)]'
              : 'text-white/70 hover:bg-white/10 hover:text-white'
            }`}
        >
          <span className={`text-base transition-transform duration-700 ${turntableActive ? 'animate-spin-slow' : ''}`}>
            {turntableActive ? '⟳' : '⟳'}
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
