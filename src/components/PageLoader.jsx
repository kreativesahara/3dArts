import React from 'react';
import { motion } from 'framer-motion';

const PageLoader = () => {
  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-bg-primary"
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.2 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="relative w-32 h-32" style={{ perspective: '800px' }}>
        <motion.div
          className="w-full h-full relative"
          style={{ transformStyle: 'preserve-3d' }}
          animate={{ rotateX: [0, 360], rotateY: [0, 360] }}
          transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
        >
          {/* Front */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'translateZ(64px)' }} />
          {/* Back */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'rotateY(180deg) translateZ(64px)' }} />
          {/* Right */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'rotateY(90deg) translateZ(64px)' }} />
          {/* Left */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'rotateY(-90deg) translateZ(64px)' }} />
          {/* Top */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'rotateX(90deg) translateZ(64px)' }} />
          {/* Bottom */}
          <div className="absolute inset-0 border-2 border-accent-primary bg-accent-primary/5" style={{ transform: 'rotateX(-90deg) translateZ(64px)' }} />
        </motion.div>

        {/* Inner solid core */}
        <motion.div
          className="absolute inset-0 m-auto w-10 h-10 bg-accent-secondary rounded-sm shadow-[0_0_30px_#00d4ff]"
          animate={{ scale: [1, 1.4, 1], rotateZ: [0, 180, 360] }}
          transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
        />
      </div>

      <motion.div 
        className="absolute bottom-1/3 text-accent-primary font-mono text-xs tracking-[0.3em] uppercase"
        animate={{ opacity: [0.3, 1, 0.3] }}
        transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        Loading Sector
      </motion.div>
    </motion.div>
  );
};

export default PageLoader;
