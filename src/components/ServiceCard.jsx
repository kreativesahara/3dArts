import { useState } from 'react';
import { motion } from 'framer-motion';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * `media` = { webm, mp4, poster } for a looping clip (much lighter than a GIF),
 * or pass a plain `image` URL.
 */
const ServiceCard = ({ title, description, image, media }) => {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [reducedMotion] = useState(prefersReducedMotion);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (e.clientX - cx) / (rect.width / 2);
    const dy = (e.clientY - cy) / (rect.height / 2);
    setTilt({ x: dy * -4, y: dx * 4 });
  };

  const handleMouseLeave = () => setTilt({ x: 0, y: 0 });

  return (
    <div style={{ perspective: 1200 }} className="h-full">
      <motion.section 
        animate={{ rotateX: tilt.x, rotateY: tilt.y }}
        transition={{ type: 'spring', stiffness: 150, damping: 20 }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="group relative bg-surface-glass backdrop-blur-md border border-border-color rounded-lg p-0 text-center flex flex-col h-full overflow-hidden transition-colors duration-base ease-smooth hover:border-accent-primary shadow-[0_10px_30px_rgba(0,0,0,0.2)] hover:shadow-[0_20px_40px_rgba(0,0,0,0.4),0_0_20px_rgba(108,99,255,0.2)] cursor-default"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {/* Interactive Glare layer */}
        <div 
          className="absolute inset-0 z-20 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-base mix-blend-screen"
          style={{
            background: `radial-gradient(circle at ${50 + tilt.y * 10}% ${50 - tilt.x * 10}%, rgba(255,255,255,0.15) 0%, transparent 60%)`
          }}
        />
        
        {/* 2:1 Ratio — Image Content */}
        <div className="relative w-full h-64 sm:h-80 overflow-hidden border-b border-white/[0.05]">
          {media ? (
            <video
              className="w-full h-full object-cover sm:max-md:object-scale-down transform transition-transform duration-slow group-hover:scale-110"
              poster={media.poster}
              autoPlay={!reducedMotion}
              loop
              muted
              playsInline
              preload={reducedMotion ? 'none' : 'metadata'}
              aria-label={`${title} showcase animation`}
            >
              <source src={media.webm} type="video/webm" />
              <source src={media.mp4} type="video/mp4" />
            </video>
          ) : (
            <img
              src={image}
              alt={`${title} showcase image`}
              loading="lazy"
              className="w-full h-full object-cover sm:max-md:object-scale-down transform transition-transform duration-slow group-hover:scale-110"
            />
          )}
          {/* Subtle overlay */}
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0a0a0f] to-transparent pointer-events-none z-10" />
        </div>

        {/* Content with simulated Z-depth popup */}
        <div 
          className="p-lg pt-md flex flex-col justify-center flex-grow relative z-10 transform-gpu transition-transform duration-base"
          style={{ transform: 'translateZ(20px)' }}
        >
          <h2 className="text-text-primary text-base font-bold mb-sm p-0 leading-tight tracking-tight">{title}</h2>
          <p className="text-text-secondary text-xs leading-relaxed p-0 opacity-90">{description}</p>
        </div>
        
      </motion.section>
    </div>
  );
};

export default ServiceCard;
