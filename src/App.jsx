import { lazy, Suspense, useRef, useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, useInView } from 'framer-motion';
import Navbar from './components/navbar/Navbar';
import Footer from './components/Footer';
import ShowcaseWebm from './assets/animateone.webm';
import ShowcaseMp4 from './assets/animateone.mp4';
import ShowcasePoster from './assets/animateone-poster.webp';

const SHOWCASE_MEDIA = { webm: ShowcaseWebm, mp4: ShowcaseMp4, poster: ShowcasePoster };
import Clock from './components/clock/Clock';
import ServiceCard from './components/ServiceCard';
import { TypewriterCursor, LaserTypewriter } from './components/TextEffects';
import CustomPointer from './components/CustomPointer';
import { preloadRoute } from './routes/pages';

// three.js is heavy; the hero background loads after first paint.
const InteractiveBackground = lazy(() => import('./components/InteractiveBackground'));
import servicesData from '../data/services.json';

import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

/* ─────────────────────────────────────────────────────────────
   ANIMATED STAT COUNTER
   ───────────────────────────────────────────────────────────── */
const StatCounter = ({ value, label, suffix = '+' }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-60px' });
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isInView) return;
    let start = 0;
    const duration = 1400;
    const step = 16;
    const increment = value / (duration / step);
    const timer = setInterval(() => {
      start += increment;
      if (start >= value) { setCount(value); clearInterval(timer); }
      else setCount(Math.floor(start));
    }, step);
    return () => clearInterval(timer);
  }, [isInView, value]);

  return (
    <div ref={ref} className="flex flex-col items-center gap-1">
      <span className={`font-mono text-[clamp(2rem,5vw,3.5rem)] font-black bg-gradient-to-br from-accent-primary to-accent-secondary bg-clip-text text-transparent leading-none ${isInView ? 'counter-flash' : 'opacity-0'}`}>
        {count}{suffix}
      </span>
      <span className="font-sans text-[0.75rem] font-semibold uppercase tracking-[0.15em] text-text-secondary">{label}</span>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   INTEREST CARD
   ───────────────────────────────────────────────────────────── */
const INTERESTS = [
  {
    id: 'games',
    label: 'GAME DEV',
    accent: '#6c63ff',
    accentRgb: '108,99,255',
    tagline: 'Real-time worlds, GPU-first thinking',
    detail: 'Game engines, shaders, procedural generation, physics simulations — the intersection of art and code running at 60fps.',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10" aria-hidden="true">
        <rect x="4" y="14" width="40" height="20" rx="6" stroke="currentColor" strokeWidth="2.5"/>
        <circle cx="14" cy="24" r="3" fill="currentColor"/>
        <line x1="20" y1="24" x2="26" y2="24" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="23" y1="21" x2="23" y2="27" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <circle cx="34" cy="22" r="1.5" fill="currentColor"/>
        <circle cx="38" cy="24" r="1.5" fill="currentColor"/>
        <circle cx="34" cy="26" r="1.5" fill="currentColor"/>
        <circle cx="30" cy="24" r="1.5" fill="currentColor"/>
      </svg>
    ),
  },
  {
    id: 'cars',
    label: 'AUTOMOTIVE',
    accent: '#00d4ff',
    accentRgb: '0,212,255',
    tagline: 'Machines as sculpture, speed as poetry',
    detail: 'Automotive 3D modeling, cinematic renders, interactive showrooms. Every curve studied, every surface lit with intent.',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10" aria-hidden="true">
        <path d="M6 28l4-10h28l4 10" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
        <rect x="4" y="28" width="40" height="8" rx="3" stroke="currentColor" strokeWidth="2.5"/>
        <circle cx="14" cy="38" r="3" stroke="currentColor" strokeWidth="2.5"/>
        <circle cx="34" cy="38" r="3" stroke="currentColor" strokeWidth="2.5"/>
        <path d="M12 18h6l2-5h8l2 5h6" stroke="currentColor" strokeWidth="2"/>
      </svg>
    ),
  },
  {
    id: 'robotics',
    label: 'ROBOTICS',
    accent: '#ff6b35',
    accentRgb: '255,107,53',
    tagline: 'Metal minds, mechanical motion',
    detail: 'Mechanical rigging, servo simulation, robotic arm animation. Where engineering schematics meet cinematic storytelling.',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" className="w-10 h-10" aria-hidden="true">
        <rect x="14" y="18" width="20" height="20" rx="3" stroke="currentColor" strokeWidth="2.5"/>
        <rect x="20" y="10" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="2.5"/>
        <line x1="24" y1="18" x2="24" y2="10" stroke="currentColor" strokeWidth="2"/>
        <circle cx="19" cy="25" r="2" fill="currentColor"/>
        <circle cx="29" cy="25" r="2" fill="currentColor"/>
        <path d="M20 31h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
        <line x1="14" y1="22" x2="8" y2="22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="34" y1="22" x2="40" y2="22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="14" y1="32" x2="8" y2="36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="34" y1="32" x2="40" y2="36" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="18" y1="38" x2="16" y2="44" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
        <line x1="30" y1="38" x2="32" y2="44" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
      </svg>
    ),
  },
];

/* ─────────────────────────────────────────────────────────────
   TECH MARQUEE
   ───────────────────────────────────────────────────────────── */
const ROW1 = ['React', 'Vite', 'Three.js', 'WebGL', 'GLSL', 'Framer Motion', 'TailwindCSS', 'JavaScript', 'Node.js', 'Git'];
const ROW2 = ['Autodesk Maya', 'GLTF / GLB', 'Blender', 'GSAP', 'OrbitControls', 'PBR Materials', 'React Router', 'ESLint', 'Vercel', 'Figma'];

const MarqueeRow = ({ items, reverse = false }) => {
  const doubled = [...items, ...items];
  return (
    <div 
      className="overflow-hidden w-full py-2 relative"
      style={{
        maskImage: 'linear-gradient(to right, transparent, black 10%, black 90%, transparent)',
        WebkitMaskImage: 'linear-gradient(to right, transparent, black 10%, black 90%, transparent)',
      }}
    >
      <div className={`flex gap-3 whitespace-nowrap ${reverse ? 'marquee-track-right' : 'marquee-track-left'}`}>
        {doubled.map((tech, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-glass border border-border-color text-text-secondary text-sm font-mono font-medium hover:border-accent-primary hover:text-text-primary transition-colors duration-fast cursor-default select-none"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary inline-block flex-shrink-0" />
            {tech}
          </span>
        ))}
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────
   SECTION REVEAL WRAPPER
   ───────────────────────────────────────────────────────────── */
const RevealSection = ({ children, className = '', delay = 0 }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-80px' });
  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 40 }}
      animate={isInView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.7, delay, ease: [0.4, 0, 0.2, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/* ─────────────────────────────────────────────────────────────
   APP
   ───────────────────────────────────────────────────────────── */
function App() {
  const [heroTilt, setHeroTilt] = useState({ x: 0, y: 0 });

  const flyingCubes = useMemo(() => {
    return [...Array(6)].map(() => ({
      size: Math.random() * 200 + 80, // 80px to 280px
      top: Math.random() * 80 + 10 + '%', // 10% to 90% of hero height
      duration: Math.random() * 30 + 20, // 20s to 50s
      delay: Math.random() * -30, 
      opacity: Math.random() * 0.15 + 0.05,
    }));
  }, []);

  const handleHeroMouseMove = (e) => {
    const { innerWidth, innerHeight } = window;
    // Calculate normalized mouse position (-1 to 1) and scale for tilt angle
    const x = (e.clientX / innerWidth - 0.5) * 15;
    const y = (e.clientY / innerHeight - 0.5) * -15;
    setHeroTilt({ x: y, y: x });
  };

  useEffect(() => {
    // Respect users who ask for less motion: native scrolling only.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      syncTouch: false,
    });

    let rafId;
    function raf(time) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId); // previously leaked a rAF loop per visit
      lenis.destroy();
    };
  }, []);

  return (
    <div className="min-h-screen bg-bg-primary overflow-x-hidden cursor-none md:cursor-auto">
      <CustomPointer />
      <Navbar />

      {/* ══════════════════════════════════════════════════════
          § 1 — HERO
          ══════════════════════════════════════════════════════ */}
      <header
        id="hero"
        onMouseMove={handleHeroMouseMove}
        onMouseLeave={() => setHeroTilt({ x: 0, y: 0 })}
        className="relative min-h-screen flex items-center justify-center overflow-hidden dot-grid-bg"
        style={{
          perspective: 1200,
          background: `
            radial-gradient(ellipse 80% 60% at 50% 0%, rgba(108,99,255,0.12) 0%, transparent 70%),
            radial-gradient(ellipse 60% 40% at 80% 80%, rgba(0,212,255,0.08) 0%, transparent 60%),
            #0a0a0f
          `,
          backgroundImage: `
            radial-gradient(rgba(108,99,255,0.15) 1px, transparent 1px),
            radial-gradient(ellipse 80% 60% at 50% 0%, rgba(108,99,255,0.12) 0%, transparent 70%),
            radial-gradient(ellipse 60% 40% at 80% 80%, rgba(0,212,255,0.08) 0%, transparent 60%)
          `,
          backgroundSize: '32px 32px, 100% 100%, 100% 100%',
        }}
      >
        {/* Animated ambient orbs */}
        <div className="absolute top-[-80px] right-[-80px] w-[500px] h-[500px] rounded-full bg-accent-primary/10 blur-[120px] animate-blob-float pointer-events-none" />
        <div className="absolute bottom-[-80px] left-[-80px] w-[500px] h-[500px] rounded-full bg-accent-secondary/8 blur-[120px] animate-blob-float pointer-events-none" style={{ animationDelay: '-5s' }} />

        {/* ── Flying Irregular Cubes ── */}
        <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
          {flyingCubes.map((cube, i) => (
            <motion.div
              key={i}
              className="absolute border border-accent-primary bg-accent-primary"
              style={{
                width: cube.size,
                height: cube.size,
                top: cube.top,
                opacity: cube.opacity,
                boxShadow: '0 0 20px var(--accent-primary)',
              }}
              initial={{ x: '-10vw', rotate: 0, rotateX: 0, rotateY: 0 }}
              animate={{ x: '110vw', rotate: 360, rotateX: 180, rotateY: 180 }}
              transition={{
                duration: cube.duration,
                repeat: Infinity,
                ease: 'linear',
                delay: cube.delay,
              }}
            />
          ))}
        </div>

        {/* HUD — top-left */}
        <div className="absolute top-28 left-6 z-20 font-mono text-[0.65rem] text-accent-primary/60 flex flex-col gap-1 select-none hidden md:flex">
          <span className="hud-blink">● SYSTEM ONLINE</span>
          <span>LAT 0.000° · LON 0.000°</span>
          <span>RENDER_ENGINE: WebGL2</span>
        </div>

        {/* HUD — top-right */}
        <div className="absolute top-28 right-6 z-20 font-mono text-[0.65rem] text-accent-secondary/60 flex flex-col gap-1 text-right select-none hidden md:flex">
          <span>FPS: 60.00</span>
          <span>BUILD: v0.0.0</span>
          <span className="hud-blink">VITE HMR ACTIVE ●</span>
        </div>

        {/* Hero content */}
        <motion.article 
          animate={{ rotateX: heroTilt.x, rotateY: heroTilt.y }}
          transition={{ type: 'spring', stiffness: 100, damping: 30 }}
          className="relative z-10 flex flex-col items-center text-center gap-6 px-6 pt-24 transform-gpu"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Eyebrow tag */}
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-accent-primary/30 bg-accent-primary/8 text-accent-primary text-xs font-mono font-semibold tracking-widest uppercase"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary animate-pulse inline-block" />
            3D Developer · Designer · Creator
          </motion.div>

          {/* Brand name */}
          <TypewriterCursor
            text="Kreativ_ Sahara"
            delay={400}
            speed={100}
            className="text-[clamp(3rem,9vw,7rem)] font-black tracking-tighter bg-gradient-to-br from-accent-primary via-accent-glow to-accent-secondary bg-clip-text text-transparent leading-none"
          />

          {/* Tagline */}
          <div className="mt-1 text-[clamp(1rem,2.2vw,1.35rem)] text-text-secondary max-w-[560px] leading-relaxed">
            <LaserTypewriter
              text="Where code meets physics, cars meet shaders, and robots come alive."
              delay={2000}
              speed={0.05}
            />
          </div>

          {/* CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 1.6 }}
            className="flex flex-wrap gap-4 justify-center mt-4"
          >
            <Link
              to="/playground"
              id="hero-cta-playground"
              onMouseEnter={() => preloadRoute('/playground')}
              onFocus={() => preloadRoute('/playground')}
              className="group relative px-8 py-3.5 rounded-full bg-gradient-to-r from-accent-primary to-accent-secondary text-white font-semibold text-sm tracking-wide shadow-glow hover:shadow-[0_0_40px_rgba(108,99,255,0.5)] transition-all duration-base hover:scale-105 overflow-hidden"
            >
              <span className="relative z-10">Enter Playground →</span>
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-base rounded-full" />
            </Link>
            <a
              href="#work"
              id="hero-cta-work"
              className="px-8 py-3.5 rounded-full border border-border-hover bg-surface-glass backdrop-blur-md text-text-primary font-semibold text-sm tracking-wide hover:border-accent-primary hover:text-accent-primary transition-all duration-base hover:scale-105"
            >
              View Work ↓
            </a>
          </motion.div>
        </motion.article>

        {/* Scroll indicator */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 scroll-bounce z-10">
          <span className="font-mono text-[0.6rem] text-text-secondary/50 uppercase tracking-widest">Scroll</span>
          <svg width="16" height="24" viewBox="0 0 16 24" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="14" height="22" rx="7" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5"/>
            <rect x="6" y="4" width="4" height="6" rx="2" fill="rgba(108,99,255,0.7)"/>
          </svg>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════
          WRAPPER FOR 3D BACKGROUND (Covers Sec 2 to Sec 6)
          ══════════════════════════════════════════════════════ */}
      <div className="relative">
        <Suspense fallback={null}><InteractiveBackground /></Suspense>

        {/* ══════════════════════════════════════════════════════
            § 2 — ABOUT STRIP  (stat counters + clock)
            ══════════════════════════════════════════════════════ */}
      <RevealSection className="w-full py-16 px-6" delay={0}>
        <div className="max-w-[900px] mx-auto">
          {/* Stats row */}
          <div className="bg-surface-glass backdrop-blur-xl border border-border-color rounded-2xl px-8 py-10 grid grid-cols-2 md:grid-cols-4 gap-8 divide-y-0 divide-border-color">
            <StatCounter value={3}  suffix="+"  label="Years Coding" />
            <StatCounter value={20} suffix="+"  label="3D Projects" />
            <StatCounter value={500} suffix="+" label="Commits Pushed" />
            <StatCounter value={12} suffix="+"  label="Tech Tools" />
          </div>

          {/* Clock */}
          <Clock />
        </div>
      </RevealSection>

      {/* ══════════════════════════════════════════════════════
          § 3 — INTERESTS  (Games · Cars · Robotics)
          ══════════════════════════════════════════════════════ */}
      <section id="interests" className="py-20 px-6">
        <RevealSection className="text-center mb-14">
          <span className="font-mono text-xs text-accent-primary uppercase tracking-[0.2em]">What drives me</span>
          <h2 className="text-[clamp(1.75rem,4vw,3rem)] font-extrabold text-text-primary mt-2">
            Passions &amp; Domains
          </h2>
        </RevealSection>

        <div className="max-w-[1100px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
          {INTERESTS.map((item, i) => (
            <RevealSection key={item.id} delay={i * 0.12} className="h-full">
              <div
                className="interest-card-scan group relative flex flex-col gap-5 p-8 rounded-2xl bg-surface-glass backdrop-blur-md border border-border-color overflow-hidden cursor-default transition-all duration-base hover:-translate-y-2 h-full"
                style={{
                  '--scan-color': item.accent,
                  color: item.accent,
                  borderColor: 'rgba(255,255,255,0.06)',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = item.accent + '55';
                  e.currentTarget.style.boxShadow = `0 20px 60px rgba(${item.accentRgb},0.15), 0 0 0 1px ${item.accent}33`;
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.06)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {/* Glow corner */}
                <div
                  className="absolute top-0 right-0 w-32 h-32 rounded-full blur-[60px] opacity-20 pointer-events-none"
                  style={{ background: item.accent }}
                />

                {/* Icon */}
                <div
                  className="w-14 h-14 rounded-xl flex items-center justify-center"
                  style={{ background: `rgba(${item.accentRgb},0.12)`, color: item.accent }}
                >
                  {item.icon}
                </div>

                {/* Label */}
                <div>
                  <p className="font-mono text-[0.65rem] tracking-[0.2em] uppercase mb-1.5" style={{ color: item.accent }}>
                    {item.label}
                  </p>
                  <h3 className="text-text-primary font-bold text-lg leading-snug">{item.tagline}</h3>
                </div>

                {/* Detail */}
                <p className="text-text-secondary text-sm leading-relaxed">{item.detail}</p>

                {/* Bottom accent line */}
                <div
                  className="absolute bottom-0 left-0 h-[2px] w-0 group-hover:w-full transition-all duration-slow rounded-full"
                  style={{ background: `linear-gradient(90deg, ${item.accent}, transparent)` }}
                />
              </div>
            </RevealSection>
          ))}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════
          § 4 — TECH MARQUEE
          ══════════════════════════════════════════════════════ */}
      <RevealSection className="py-16 overflow-hidden bg-[rgba(18,18,26,0.65)] backdrop-blur-xl border-y border-border-color shadow-[0_0_80px_rgba(0,0,0,0.5)] my-10" delay={0}>
        <div className="text-center mb-10">
          <span className="font-mono text-xs text-accent-secondary uppercase tracking-[0.2em]">The stack</span>
          <h2 className="text-[clamp(1.5rem,3.5vw,2.5rem)] font-extrabold text-text-primary mt-2">Tools &amp; Technologies</h2>
        </div>
        <div className="flex flex-col gap-3 max-w-[1400px] mx-auto">
          <MarqueeRow items={ROW1} reverse={false} />
          <MarqueeRow items={ROW2} reverse={true} />
        </div>
      </RevealSection>

      {/* ══════════════════════════════════════════════════════
          § 5 — SERVICES
          ══════════════════════════════════════════════════════ */}
      <section id="work" className="py-20 px-6">
        <RevealSection className="text-center mb-14">
          <span className="font-mono text-xs text-accent-primary uppercase tracking-[0.2em]">What I build</span>
          <h2 className="text-[clamp(1.75rem,4vw,3rem)] font-extrabold text-text-primary mt-2">Services</h2>
        </RevealSection>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 max-w-[1280px] mx-auto">
          {servicesData.map((service, i) => (
            <RevealSection key={service.id} delay={i * 0.1}>
              <ServiceCard
                title={service.title}
                description={service.description}
                media={SHOWCASE_MEDIA}
              />
            </RevealSection>
          ))}
        </div>
      </section>

      {/* ══════════════════════════════════════════════════════
          § 6 — CTA BAND  (Enter the Garage)
          ══════════════════════════════════════════════════════ */}
      <RevealSection className="px-6 py-8 mb-4" delay={0}>
        <div
          className="relative max-w-[1100px] mx-auto rounded-3xl overflow-hidden border border-border-color p-12 md:p-20 text-center"
          style={{
            background: 'linear-gradient(135deg, rgba(108,99,255,0.08) 0%, rgba(0,212,255,0.05) 100%)',
          }}
        >
          {/* Background glow orbs */}
          <div className="absolute top-1/2 left-1/4 w-72 h-72 rounded-full bg-accent-primary/10 blur-[100px] pointer-events-none -translate-y-1/2" />
          <div className="absolute top-1/2 right-1/4 w-72 h-72 rounded-full bg-accent-secondary/10 blur-[100px] pointer-events-none -translate-y-1/2" />

          {/* Corner HUD marks */}
          <div className="absolute top-4 left-4 w-6 h-6 border-t-2 border-l-2 border-accent-primary/40 rounded-tl-sm" />
          <div className="absolute top-4 right-4 w-6 h-6 border-t-2 border-r-2 border-accent-primary/40 rounded-tr-sm" />
          <div className="absolute bottom-4 left-4 w-6 h-6 border-b-2 border-l-2 border-accent-primary/40 rounded-bl-sm" />
          <div className="absolute bottom-4 right-4 w-6 h-6 border-b-2 border-r-2 border-accent-primary/40 rounded-br-sm" />

          <div className="relative z-10 flex flex-col items-center gap-6">
            <span className="font-mono text-xs text-accent-primary uppercase tracking-[0.25em]">Interactive Experience</span>
            <h2 className="text-[clamp(2rem,5vw,4rem)] font-black text-text-primary leading-tight">
              Ready to enter{' '}
              <span className="bg-gradient-to-r from-accent-primary to-accent-secondary bg-clip-text text-transparent">
                the garage?
              </span>
            </h2>
            <p className="text-text-secondary text-lg max-w-md leading-relaxed">
              A real-time 3D garage with a Porsche 911 — built in Three.js, lit with PBR. Explore it live in the browser.
            </p>
            <Link
              to="/playground"
              id="cta-launch-playground"
              onMouseEnter={() => preloadRoute('/playground')}
              onFocus={() => preloadRoute('/playground')}
              className="group relative mt-2 px-10 py-4 rounded-full bg-gradient-to-r from-accent-primary to-accent-secondary text-white font-bold text-base tracking-wide shadow-glow hover:shadow-[0_0_60px_rgba(108,99,255,0.6)] transition-all duration-base hover:scale-105 overflow-hidden"
            >
              <span className="relative z-10 flex items-center gap-2">
                Launch Playground
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none" className="group-hover:translate-x-1 transition-transform duration-fast" aria-hidden="true">
                  <path d="M3 9h12M10 4l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </span>
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-base rounded-full" />
            </Link>

            {/* Tech badges */}
            <div className="flex flex-wrap gap-2 justify-center mt-2">
              {['Three.js', 'WebGL', 'OrbitControls', 'GLTF/GLB', 'PBR Lighting'].map(t => (
                <span key={t} className="px-3 py-1 text-xs font-mono text-text-secondary border border-border-color rounded-full bg-surface-glass">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </RevealSection>

      </div> {/* END OF 3D BACKGROUND WRAPPER */}

      <Footer />
    </div>
  );
}

export default App;