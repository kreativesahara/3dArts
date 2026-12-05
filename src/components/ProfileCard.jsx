import { useRef, useState } from 'react';
import { motion, useInView, AnimatePresence } from 'framer-motion';
import ProfileImage from '../assets/kiogora_profile.png';

/* ─────────────────────────────────────────────────────────────
   DATA
   ───────────────────────────────────────────────────────────── */
const CAREER = [
  {
    year: '2026 — Present',
    role: 'Software Engineer',
    org: 'Jays Pyrotechnics Limited',
    accent: '#6c63ff',
    icon: '⚙️',
  },
  {
    year: '2025',
    role: 'IT Specialist',
    org: 'Kenya Forest Service',
    accent: '#00d4ff',
    icon: '🛡️',
  },
  {
    // TODO: this entry also had `year: '2024 — 2025'` and
    // `role: 'Data Annotation Specialist'`, silently overwritten by the
    // duplicate keys below. Give that role its own entry (with its org).
    year: '2023 — Present',
    role: 'Founder & Manager',
    org: 'Kreativ Sahara',
    accent: '#ff6b35',
    icon: '🎨',
  },
  {
    year: '2022',
    role: 'Public Sector IT Support',
    org: 'Kenya National Bureau of Statistics (KNBS)',
    accent: '#00d4ff',
    icon: '📊',
  },
  {
    year: 'Earlier',
    role: 'Web & Graphics Developer',
    org: 'SHANFIX CLOUD HOSTING LTD',
    accent: '#6c63ff',
    icon: '🌐',
  },
];

const SKILLS = [
  'Machine Learning', 'Generative AI', 'Automation',
  'React', 'Vite', 'Three.js', 'Python',
  'Data Annotation', 'Web Development', 'Graphics Design',
  'IT Support', 'Research', 'Maya 3D',
];

const SPECIALISMS = [
  { label: 'ML / AI', color: '#a855f7' },
  { label: 'Generative AI', color: '#6c63ff' },
  { label: 'Automation', color: '#00d4ff' },
  { label: '3D / WebGL', color: '#ff6b35' },
];

/* ─────────────────────────────────────────────────────────────
   TIMELINE ITEM
   ───────────────────────────────────────────────────────────── */
const TimelineItem = ({ item, index }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-40px' });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, x: -24 }}
      animate={isInView ? { opacity: 1, x: 0 } : {}}
      transition={{ duration: 0.5, delay: index * 0.09, ease: [0.4, 0, 0.2, 1] }}
      className="relative flex gap-4 group"
    >
      {/* Vertical line */}
      <div className="flex flex-col items-center">
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 border-2 shadow-sm transition-all duration-300 group-hover:scale-110"
          style={{
            borderColor: item.accent,
            background: `rgba(${hexToRgb(item.accent)},0.12)`,
            boxShadow: `0 0 12px ${item.accent}40`,
          }}
        >
          <span>{item.icon}</span>
        </div>
        {index < CAREER.length - 1 && (
          <div className="w-[1px] flex-1 mt-1 bg-gradient-to-b from-border-color to-transparent min-h-[24px]" />
        )}
      </div>

      {/* Content */}
      <div className="pb-6 flex-1">
        <span
          className="font-mono text-[0.65rem] uppercase tracking-[0.15em] font-semibold"
          style={{ color: item.accent }}
        >
          {item.year}
        </span>
        <p className="text-text-primary font-semibold text-sm mt-0.5 leading-tight">{item.role}</p>
        <p className="text-text-secondary text-xs mt-0.5 leading-relaxed">{item.org}</p>
      </div>
    </motion.div>
  );
};

/* helper */
function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `${r},${g},${b}`;
}

/* ─────────────────────────────────────────────────────────────
   PROFILE CARD
   ───────────────────────────────────────────────────────────── */
const ProfileCard = () => {
  const cardRef = useRef(null);
  const isInView = useInView(cardRef, { once: true, margin: '-60px' });
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseMove = (e) => {
    setIsHovered(true);
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = (e.clientX - cx) / (rect.width / 2);
    const dy = (e.clientY - cy) / (rect.height / 2);
    setTilt({ x: dy * -6, y: dx * 6 });
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setTilt({ x: 0, y: 0 });
  };

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 30 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
      style={{
        perspective: 1200,
      }}
      className="w-full max-w-[380px] mx-auto md:mx-0"
    >
      {/* Tilt wrapper */}
      <motion.div
        animate={{ rotateX: tilt.x, rotateY: tilt.y }}
        transition={{ type: 'spring', stiffness: 100, damping: 30 }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="relative rounded-2xl overflow-hidden border border-border-color bg-surface-glass backdrop-blur-xl cursor-default"
        style={{
          transformStyle: 'preserve-3d',
          boxShadow: '0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px rgba(108,99,255,0.1)',
        }}
      >
        {/* Portrait section — transparent PNG floats on dark themed bg */}
        <div
          className="relative w-full overflow-hidden"
          style={{
            minHeight: '340px',
            background: `
              radial-gradient(ellipse 70% 60% at 50% 100%, rgba(108,99,255,0.18) 0%, transparent 70%),
              radial-gradient(ellipse 60% 40% at 20% 20%, rgba(0,212,255,0.07) 0%, transparent 60%),
              linear-gradient(180deg, #0e0e1a 0%, #0a0a0f 100%)
            `,
          }}
        >
          {/* Dot grid texture */}
          <div
            className="absolute inset-0 pointer-events-none opacity-30"
            style={{
              backgroundImage: 'radial-gradient(rgba(108,99,255,0.3) 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          {/* Glow orb behind figure */}
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full bg-accent-primary/20 blur-[70px] pointer-events-none" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-32 h-32 rounded-full bg-accent-secondary/15 blur-[40px] pointer-events-none" />

          {/* Neon arc ring behind the subject */}
          <div
            className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-64 h-64 rounded-full pointer-events-none"
            style={{
              border: '1.5px solid rgba(108,99,255,0.25)',
              boxShadow: '0 0 40px rgba(108,99,255,0.15), inset 0 0 40px rgba(108,99,255,0.08)',
            }}
          />

          {/* The actual transparent PNG — no background interference */}
          <img
            src={ProfileImage}
            alt="Kiogora Mwongera — Software Engineer & AI Researcher"
            className="relative z-10 w-full h-auto object-contain object-bottom block"
            style={{ maxHeight: '340px', filter: 'drop-shadow(0 0 24px rgba(108,99,255,0.35)) drop-shadow(0 8px 32px rgba(0,0,0,0.7))' }}
          />

          {/* Beamer / Barcode Scanline Effect (Active when not hovered) */}
          <AnimatePresence>
            {!isHovered && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5 }}
                className="absolute inset-0 z-30 pointer-events-none overflow-hidden"
              >
                <motion.div
                  animate={{ y: ["-20px", "360px", "-20px"] }}
                  transition={{ duration: 6, ease: "linear", repeat: Infinity }}
                  className="w-full h-[2px] bg-accent-primary"
                  style={{
                    boxShadow: '0 0 20px 2px rgba(108,99,255, 0.8), 0 0 8px 1px rgba(0,212,255, 0.9)',
                    opacity: 0.8,
                    maskImage: 'linear-gradient(to right, black 0%, transparent 40%, transparent 60%, black 100%)',
                    WebkitMaskImage: 'linear-gradient(to right, black 0%, transparent 40%, transparent 60%, black 100%)',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* HUD corner marks */}
          {[
            'top-3 left-3 border-t-2 border-l-2 rounded-tl-sm',
            'top-3 right-3 border-t-2 border-r-2 rounded-tr-sm',
            'bottom-3 left-3 border-b-2 border-l-2 rounded-bl-sm',
            'bottom-3 right-3 border-b-2 border-r-2 rounded-br-sm',
          ].map((cls, i) => (
            <div key={i} className={`absolute w-4 h-4 border-accent-primary/40 ${cls}`} />
          ))}

          {/* Status badge */}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(10,10,15,0.8)] backdrop-blur-sm border border-accent-primary/30 text-[0.6rem] font-mono text-accent-primary uppercase tracking-widest z-20">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary animate-pulse" />
            Available for hire
          </div>

          {/* Name — sits at bottom of the portrait box */}
          <div className="absolute bottom-0 inset-x-0 z-20 px-5 pb-4 bg-gradient-to-t from-[#0a0a0f] via-[rgba(10,10,15,0.85)] to-transparent pt-10">
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              animate={isInView ? { opacity: 1, y: 0 } : {}}
              transition={{ delay: 0.3, duration: 0.5 }}
              className="text-2xl font-black text-white leading-tight tracking-tight"
            >
              Kiogora Mwongera
            </motion.h2>
            <motion.p
              initial={{ opacity: 0 }}
              animate={isInView ? { opacity: 1 } : {}}
              transition={{ delay: 0.45, duration: 0.5 }}
              className="text-xs font-mono text-accent-secondary mt-0.5"
            >
              Software Engineer · AI Researcher · Creator
            </motion.p>
          </div>
        </div>

        {/* Info section */}
        <div className="p-5 flex flex-col gap-4">

          {/* Specialism pills */}
          <div className="flex flex-wrap gap-1.5">
            {SPECIALISMS.map((s) => (
              <span
                key={s.label}
                className="px-2.5 py-0.5 rounded-full text-[0.65rem] font-mono font-semibold border"
                style={{
                  borderColor: s.color + '50',
                  color: s.color,
                  background: `rgba(${hexToRgb(s.color)},0.08)`,
                }}
              >
                {s.label}
              </span>
            ))}
          </div>

          {/* Bio snippet */}
          <p className="text-text-secondary text-xs leading-relaxed">
            Kenyan Software Engineer & ICT Researcher specializing in{' '}
            <span className="text-accent-primary font-semibold">Machine Learning</span>,{' '}
            <span className="text-accent-secondary font-semibold">Generative AI</span>, and{' '}
            <span className="text-accent-glow font-semibold">Automation</span>.
            JKUAT graduate. Founder of Kreativ Sahara.
          </p>

          {/* Divider */}
          <div className="h-px bg-gradient-to-r from-transparent via-border-color to-transparent" />

          {/* Meta row */}
          <div className="flex items-center justify-between text-[0.65rem] font-mono text-text-secondary">
            <span>📍 Kenya</span>
            <span className="text-border-hover">·</span>
            <span>🎓 JKUAT</span>
            <span className="text-border-hover">·</span>
            <a
              href="https://ke.linkedin.com/in/kiogora-mwongera"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent-primary hover:text-accent-secondary transition-colors duration-fast"
            >
              LinkedIn ↗
            </a>
          </div>
        </div>

        {/* Ambient glow */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full bg-accent-primary/8 blur-[60px] pointer-events-none" />
      </motion.div>
    </motion.div>
  );
};

/* ─────────────────────────────────────────────────────────────
   FULL ABOUT SECTION  (card + timeline + skills)
   ───────────────────────────────────────────────────────────── */
export const AboutSection = () => {
  const titleRef = useRef(null);
  const isTitleInView = useInView(titleRef, { once: true, margin: '-60px' });

  return (
    <section className="py-20 px-6 max-w-[1200px] mx-auto">

      {/* Section heading */}
      <motion.div
        ref={titleRef}
        initial={{ opacity: 0, y: 24 }}
        animate={isTitleInView ? { opacity: 1, y: 0 } : {}}
        transition={{ duration: 0.6 }}
        className="mb-16 text-center"
      >
        <span className="font-mono text-xs text-accent-primary uppercase tracking-[0.2em]">The Engineer</span>
        <h1 className="text-[clamp(2rem,5vw,3.5rem)] font-black text-text-primary mt-2 leading-tight">
          About{' '}
          <span className="bg-gradient-to-r from-accent-primary to-accent-secondary bg-clip-text text-transparent">
            Kiogora
          </span>
        </h1>
      </motion.div>

      {/* Two-column layout */}
      <div className="flex flex-col lg:flex-row gap-12 items-start">

        {/* LEFT — Profile Card */}
        <div className="w-full lg:w-[380px] flex-shrink-0">
          <ProfileCard />
        </div>

        {/* RIGHT — Timeline + Skills */}
        <div className="flex-1 flex flex-col gap-10">

          {/* Career Timeline */}
          <div>
            <motion.p
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="font-mono text-xs text-accent-secondary uppercase tracking-[0.2em] mb-6"
            >
              Career Timeline
            </motion.p>
            <div className="flex flex-col">
              {CAREER.map((item, i) => (
                <TimelineItem key={i} item={item} index={i} />
              ))}
            </div>
          </div>

          {/* Divider */}
          <div className="h-px bg-gradient-to-r from-accent-primary/20 via-border-color to-transparent" />

          {/* Skills */}
          <div>
            <motion.p
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="font-mono text-xs text-accent-primary uppercase tracking-[0.2em] mb-4"
            >
              Skills & Tools
            </motion.p>
            <div className="flex flex-wrap gap-2">
              {SKILLS.map((skill, i) => (
                <motion.span
                  key={skill}
                  initial={{ opacity: 0, scale: 0.85 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.04, duration: 0.3 }}
                  className="px-3 py-1.5 rounded-full text-xs font-mono text-text-secondary border border-border-color bg-surface-glass hover:border-accent-primary hover:text-text-primary transition-all duration-fast cursor-default"
                >
                  {skill}
                </motion.span>
              ))}
            </div>
          </div>

          {/* Education badge */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-4 p-5 rounded-xl bg-surface-glass border border-border-color backdrop-blur-md"
          >
            <div className="w-12 h-12 rounded-xl bg-accent-primary/10 border border-accent-primary/20 flex items-center justify-center text-2xl flex-shrink-0">
              🎓
            </div>
            <div>
              <p className="text-text-primary font-semibold text-sm">Associate Degree</p>
              <p className="text-text-secondary text-xs mt-0.5">
                Jomo Kenyatta University of Agriculture and Technology (JKUAT)
              </p>
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
};

export default ProfileCard;
