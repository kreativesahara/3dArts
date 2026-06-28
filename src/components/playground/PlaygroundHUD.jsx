import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const PlaygroundHUD = ({ isLoaded }) => (
  <AnimatePresence>
    {isLoaded && (
      <motion.div 
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none select-none"
      >
        <div className="flex items-center gap-4 text-xs text-text-secondary/60 bg-bg-primary/40 backdrop-blur-md rounded-full px-5 py-2 border border-border-color/30 flex-wrap justify-center">
          <span className="text-accent-secondary font-bold">⌨️ WASD to Drive</span>
          <span className="w-px h-3 bg-border-color/40 hidden md:block" />
          <span>🖱️ Orbit</span>
          <span className="w-px h-3 bg-border-color/40 hidden md:block" />
          <span>⚙️ Scroll to Zoom</span>
          <span className="w-px h-3 bg-border-color/40 hidden md:block" />
          <span>⇧ + Drag to Pan</span>
        </div>
      </motion.div>
    )}
  </AnimatePresence>
);

export default PlaygroundHUD;
