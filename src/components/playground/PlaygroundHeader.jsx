import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const PlaygroundHeader = ({ isLoaded, api }) => {
  const [modelName, setModelName] = useState('Porsche 911');

  useEffect(() => {
    if (!isLoaded || !api?.current?.subscribeBuildStats) return undefined;
    return api.current.subscribeBuildStats((stats) => {
      setModelName(stats?.isCustomCar && stats?.modelName ? stats.modelName : 'Porsche 911');
    });
  }, [api, isLoaded]);

  return (
    <AnimatePresence>
      {isLoaded && (
        <motion.div
          initial={{ opacity: 0, y: -30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="absolute top-0 left-0 w-full pt-[calc(var(--navbar-height)+var(--space-lg))] text-center z-10 pointer-events-none select-none"
        >
          <h3 className="text-[clamp(1.75rem,4vw,3.5rem)] font-extrabold bg-gradient-to-br from-white via-accent-primary to-accent-secondary bg-clip-text text-transparent drop-shadow-2xl">
            The Garage
          </h3>
          <p className="text-text-secondary max-w-[500px] mx-auto mt-sm text-sm md:text-base leading-relaxed opacity-80 backdrop-blur-sm bg-bg-primary/10 rounded-full px-md py-xs shadow-sm">
            Interactive 3D Engineering Space — {modelName}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundHeader;
