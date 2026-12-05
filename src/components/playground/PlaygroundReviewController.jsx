import { motion, AnimatePresence } from 'framer-motion';
import { REVIEW_FEATURES } from './reviewFeatures';

// ── Detail card ────────────────────────────────────────────────
const DetailCard = ({ feature }) => (
  <motion.div
    key={feature.id}
    initial={{ opacity: 0, x: -16 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: -10 }}
    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
    className="relative w-[270px] bg-black/70 backdrop-blur-xl border rounded-2xl p-5 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-hidden"
    style={{ borderColor: feature.accent + '33' }}
  >
    {/* Glow blob */}
    <div
      className="absolute -top-10 -left-10 w-36 h-36 rounded-full opacity-20 blur-3xl pointer-events-none"
      style={{ background: feature.accent }}
    />

    {/* Badge */}
    <div
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-widest mb-3 border"
      style={{ color: feature.accent, borderColor: feature.accent + '44', background: feature.accent + '11' }}
    >
      <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: feature.accent }} />
      {feature.badge}
    </div>

    {/* Title */}
    <h2 className="text-white text-lg font-bold leading-tight mb-0.5">{feature.title}</h2>
    <p className="text-white/40 text-[10px] font-mono mb-3 leading-relaxed">{feature.subtitle}</p>

    {/* Divider */}
    <div className="h-px w-full mb-3" style={{ background: `linear-gradient(to right, ${feature.accent}66, transparent)` }} />

    {/* Body */}
    <p className="text-white/70 text-xs leading-relaxed mb-4">{feature.body}</p>

    {/* Stats */}
    <div className="grid grid-cols-3 gap-2">
      {feature.stats.map((s) => (
        <div key={s.label} className="flex flex-col gap-0.5 bg-white/5 rounded-xl p-2.5">
          <span className="font-mono text-[8px] uppercase tracking-widest text-white/40">{s.label}</span>
          <span className="font-bold text-xs text-white leading-tight">{s.value}</span>
        </div>
      ))}
    </div>

    {/* Bottom accent bar */}
    <div
      className="absolute bottom-0 left-4 right-4 h-px"
      style={{ background: `linear-gradient(to right, transparent, ${feature.accent}88, transparent)` }}
    />
  </motion.div>
);

// ── Main component ─────────────────────────────────────────────
const PlaygroundReviewController = ({ api, isLoaded, activeFeature, onFeatureChange }) => {
  if (!isLoaded) return null;

  const handleSelect = (feature) => {
    // Clicking the already-active feature deselects it
    const next = activeFeature?.id === feature.id ? null : feature;
    onFeatureChange(next);
    if (next && api.current?.focusFeature) {
      api.current.focusFeature(next.camPos, next.lookAt);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: -30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-row items-start gap-3 pointer-events-auto select-none"
    >
      {/* ── Button column ── */}
      <div className="flex flex-col gap-2">
        {/* Vertical connecting line */}
        <div className="absolute left-5 top-6 bottom-6 w-px bg-white/10 -z-10" />

        {REVIEW_FEATURES.map((feature, idx) => {
          const isActive = activeFeature?.id === feature.id;
          return (
            <div key={feature.id} className="relative flex items-center">
              <button
                onClick={() => handleSelect(feature)}
                aria-pressed={isActive}
                aria-label={`Inspect ${feature.label}`}
                title={isActive ? `Close ${feature.label}` : `Inspect ${feature.label}`}
                className={`
                  relative w-10 h-10 rounded-full flex items-center justify-center text-sm z-10
                  border transition-all duration-300
                  ${isActive
                    ? 'bg-white text-black border-white scale-110 shadow-[0_0_16px_rgba(255,255,255,0.35)]'
                    : 'bg-black/60 backdrop-blur-md border-white/20 text-white/50 hover:border-white/50 hover:text-white hover:scale-105'
                  }
                `}
              >
                {isActive && <span className="absolute inset-0 rounded-full animate-ping bg-white/20" />}
                <span className="relative z-10" aria-hidden="true">{feature.icon}</span>
              </button>

              {/* Label to the right of each button (visible when not active; hidden when panel is open) */}
              <AnimatePresence>
                {!activeFeature && (
                  <motion.span
                    initial={{ opacity: 0, x: -4 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -4 }}
                    transition={{ duration: 0.2 }}
                    className="ml-2 text-white/40 text-[10px] font-mono uppercase tracking-wider whitespace-nowrap"
                  >
                    {String(idx + 1).padStart(2, '0')} · {feature.label}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {/* ── Detail card (slides in to the right) ── */}
      <AnimatePresence mode="wait">
        {activeFeature && <DetailCard key={activeFeature.id} feature={activeFeature} />}
      </AnimatePresence>
    </motion.div>
  );
};

export default PlaygroundReviewController;
