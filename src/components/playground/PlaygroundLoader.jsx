import { motion, AnimatePresence } from 'framer-motion';

const formatMB = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/**
 * phase: 'downloading' | 'compiling' | 'ready'
 * total is 0 when the server doesn't report a usable size — the bar
 * then switches to an indeterminate sweep instead of sitting at 0 %.
 */
const PlaygroundLoader = ({ phase, loaded = 0, total = 0 }) => {
  const visible = phase !== 'ready';
  const known = total > 0;
  const percent = phase === 'compiling' ? 100 : known ? Math.min(100, (loaded / total) * 100) : 0;

  const status =
    phase === 'compiling'
      ? 'Compiling shaders…'
      : known
        ? `Streaming geometry · ${formatMB(loaded)} / ${formatMB(total)}`
        : `Streaming geometry · ${formatMB(loaded)}`;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: 'easeInOut' }}
          className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-bg-primary/95 backdrop-blur-md"
        >
          <div className="mb-12 text-center">
            <span className="font-mono text-xs text-accent-secondary uppercase tracking-[0.3em] mb-4 block">Neon Forge</span>
            <h2 className="text-3xl md:text-5xl font-extrabold text-text-primary tracking-tight font-sans">
              Assembling{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-accent-primary to-accent-secondary">Asset</span>
            </h2>
          </div>

          <div className="w-[80%] max-w-[400px] flex flex-col gap-3">
            <div className="flex justify-between items-end font-mono text-xs uppercase tracking-widest text-text-secondary">
              <span>Porsche 911 GT4</span>
              <span className="text-accent-secondary font-bold text-sm tabular-nums">
                {known || phase === 'compiling' ? `${Math.floor(percent)}%` : '···'}
              </span>
            </div>

            <div
              className="h-[2px] w-full bg-border-color/50 rounded-full overflow-hidden relative"
              role="progressbar"
              aria-label="Loading 3D model"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={known || phase === 'compiling' ? Math.floor(percent) : undefined}
            >
              {known || phase === 'compiling' ? (
                <motion.div
                  className="absolute top-0 left-0 h-full bg-gradient-to-r from-accent-primary to-accent-secondary shadow-[0_0_10px_rgba(108,99,255,0.8)] rounded-full"
                  initial={{ width: '0%' }}
                  animate={{ width: `${percent}%` }}
                  transition={{ ease: 'linear', duration: 0.15 }}
                />
              ) : (
                <motion.div
                  className="absolute top-0 h-full w-1/3 bg-gradient-to-r from-transparent via-accent-secondary to-transparent"
                  animate={{ left: ['-35%', '100%'] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
            </div>

            <p className="font-mono text-[10px] text-text-muted mt-2 text-center opacity-60 animate-pulse" aria-live="polite">
              {status}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundLoader;
