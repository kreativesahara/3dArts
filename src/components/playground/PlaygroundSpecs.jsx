import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const PlaygroundSpecs = ({ isLoaded, api }) => {
  const [stats, setStats] = useState({
    modelName: 'Porsche 911 GT4 RS',
    isCustomCar: false,
    topSpeedMph: 196,
    downforceKg: 195,
    dragCd: 0.34,
    weightLbs: 3199,
    customizedCount: 0,
  });

  useEffect(() => {
    if (!isLoaded || !api?.current?.subscribeBuildStats) return undefined;
    return api.current.subscribeBuildStats(setStats);
  }, [api, isLoaded]);

  const aeroBarScale = Math.min(1.25, Math.max(0.35, stats.downforceKg / 195));

  return (
    <AnimatePresence>
      {isLoaded && (
        <motion.div
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="absolute top-1/2 right-6 -translate-y-1/2 z-10 pointer-events-none select-none hidden lg:block"
        >
          {/* Glassmorphism Panel */}
          <div className="w-[300px] bg-surface-glass/80 backdrop-blur-xl border border-border-color/40 rounded-2xl p-6 shadow-[0_20px_40px_rgba(0,0,0,0.5)]">
            
            {/* Header */}
            <div className="flex items-center gap-3 mb-6 pb-4 border-b border-border-color/30">
              <div className="w-2 h-2 rounded-full bg-accent-secondary animate-pulse" />
              <h4 className="font-mono text-sm tracking-widest uppercase text-text-primary">
                Vehicle Specs
              </h4>
              {(stats.customizedCount > 0 || stats.isCustomCar) && (
                <span className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded bg-accent-secondary/20 text-cyan-200 border border-cyan-400/30">
                  CUSTOM ({stats.customizedCount || 1})
                </span>
              )}
            </div>

            {/* Spec List */}
            <div className="flex flex-col gap-4">
              <SpecRow label="Model" value={stats.modelName || 'Porsche 911 GT4 RS'} />
              <SpecRow label="Engine" value="4.0L Flat-6 · 7 PDK" />
              <SpecRow label="Power" value="493 hp @ 8000 rpm" />
              <SpecRow label="Top Speed" value={`${stats.topSpeedMph} mph`} />
              <SpecRow label="Downforce" value={`${stats.downforceKg} kg · Cd ${stats.dragCd}`} />
              <SpecRow label="Weight" value={`${stats.weightLbs.toLocaleString()} lbs`} />
            </div>

            {/* Simulated Data graph */}
            <div className="mt-8 pt-4 border-t border-border-color/30">
              <div className="flex justify-between items-end mb-2">
                <span className="font-mono text-[10px] text-text-muted uppercase">Aerodynamics</span>
                <span className="font-mono text-xs text-accent-primary">
                  {stats.downforceKg >= 240 ? 'High Track' : stats.downforceKg < 100 ? 'Low Drag' : 'Balanced'}
                </span>
              </div>
              <div className="flex items-end gap-1 h-10 w-full">
                {[40, 65, 85, 100, 80, 50, 30, 45, 75, 90].map((height, i) => (
                  <motion.div 
                    key={i}
                    className="flex-1 bg-accent-primary/20 rounded-sm overflow-hidden relative"
                  >
                    <motion.div 
                      className="absolute bottom-0 w-full bg-gradient-to-t from-accent-primary to-accent-secondary"
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.min(100, Math.round(height * aeroBarScale))}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                    />
                  </motion.div>
                ))}
              </div>
            </div>

          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const SpecRow = ({ label, value }) => (
  <div className="flex justify-between items-baseline gap-4">
    <span className="font-mono text-xs text-text-secondary/70 uppercase">{label}</span>
    <span className="font-sans text-sm text-text-primary font-medium text-right">{value}</span>
  </div>
);

export default PlaygroundSpecs;
