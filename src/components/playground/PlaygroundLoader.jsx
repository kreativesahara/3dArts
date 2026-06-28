import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const PlaygroundLoader = ({ progress }) => {
  const isLoaded = progress >= 100;
  // Format progress cleanly to 0 decimal places
  const progressText = Math.floor(progress || 0);

  return (
    <AnimatePresence>
      {!isLoaded && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: "easeInOut" }}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-bg-primary/95 backdrop-blur-md"
        >
          {/* Central Logo / Branding */}
          <div className="mb-12 text-center">
            <span className="font-mono text-xs text-accent-secondary uppercase tracking-[0.3em] mb-4 block">
              Neon Forge
            </span>
            <h2 className="text-3xl md:text-5xl font-extrabold text-text-primary tracking-tight font-sans">
              Assembling <span className="text-transparent bg-clip-text bg-gradient-to-r from-accent-primary to-accent-secondary">Asset</span>
            </h2>
          </div>

          {/* Progress Indicator */}
          <div className="w-[80%] max-w-[400px] flex flex-col gap-3">
            <div className="flex justify-between items-end font-mono text-xs uppercase tracking-widest text-text-secondary">
              <span>Porsche 911 GT4</span>
              <span className="text-accent-secondary font-bold text-sm">{progressText}%</span>
            </div>

            {/* Progress Bar Container */}
            <div className="h-[2px] w-full bg-border-color/50 rounded-full overflow-hidden relative">
              {/* Animated fill line */}
              <motion.div 
                className="absolute top-0 left-0 h-full bg-gradient-to-r from-accent-primary to-accent-secondary shadow-[0_0_10px_rgba(108,99,255,0.8)] rounded-full"
                initial={{ width: "0%" }}
                animate={{ width: `${progress}%` }}
                transition={{ ease: "linear", duration: 0.1 }}
              />
            </div>
            
            {/* Blinking decoding text effect */}
            <p className="font-mono text-[10px] text-text-muted mt-2 text-center opacity-50 animate-pulse">
              Parsing GLTF Geometry... {progress < 50 ? 'Loading vertices' : 'Applying materials'}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundLoader;
