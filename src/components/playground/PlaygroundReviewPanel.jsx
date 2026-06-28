import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';

const REVIEW_CONTENT = {
  overview: {
    badge: 'Full Review',
    title: 'Porsche 911 GT4',
    subtitle: '992 Generation · Track-Bred DNA',
    body: 'The 911 GT4 distils decades of motorsport heritage into a perfectly balanced sports car. Every surface has aerodynamic purpose, every component is calibrated for driver engagement above all else.',
    stats: [
      { label: 'Power',    value: '414 hp' },
      { label: '0–60 mph', value: '3.7 s' },
      { label: 'Top Speed', value: '188 mph' },
    ],
    accent: '#00c8ff',
  },
  front: {
    badge: 'Front Fascia',
    title: 'Purposeful Face',
    subtitle: 'Active Cooling · Integrated Splitter',
    body: 'The wide front apron channels air to the intercoolers and front axle brakes, while the prominent splitter generates meaningful downforce before a single degree of steering input.',
    stats: [
      { label: 'Front Lift', value: '–45 kg' },
      { label: 'Cooling Inlets', value: '3 × Active' },
      { label: 'Splitter', value: 'Carbon Fibre' },
    ],
    accent: '#00c8ff',
  },
  aero: {
    badge: 'Aerodynamics',
    title: 'Fixed-Wing Balance',
    subtitle: 'Swan-Neck Mounts · Dual-Plane Wing',
    body: 'The large fixed rear wing is mounted on swan-neck struts to keep the underside of the aerofoil clean, generating over 150 kg of rear downforce at 180 mph without destabilising balance.',
    stats: [
      { label: 'Rear Downforce', value: '+150 kg' },
      { label: 'Drag Coefficient', value: '0.34 Cd' },
      { label: 'Wing Material', value: 'CFRP' },
    ],
    accent: '#a78bfa',
  },
  engine: {
    badge: 'Rear Engine',
    title: '4.0 L Flat-Six',
    subtitle: 'Naturally Aspirated · High-Rev Unit',
    body: 'Derived directly from the 911 GT3, this naturally aspirated flat-six revs to 8,000 rpm, delivering power with an immediacy that no turbocharged unit can replicate. It is a masterclass in analogue engineering.',
    stats: [
      { label: 'Displacement', value: '3,995 cc' },
      { label: 'Max RPM',      value: '8,000 rpm' },
      { label: 'Torque',       value: '309 lb-ft' },
    ],
    accent: '#f59e0b',
  },
  wheel: {
    badge: 'Wheels & Brakes',
    title: 'Centre-Lock Forged',
    subtitle: 'PCCB Ceramic Option · Torque-Vectoring',
    body: 'Forged centre-lock aluminium wheels reduce unsprung mass by 12 %, paired with Porsche\'s optional ceramic composite brakes that resist fade through an entire trackday.',
    stats: [
      { label: 'Wheel Width',    value: '12 J × 21"' },
      { label: 'Brake Diameter', value: '408 mm' },
      { label: 'Brake Type',     value: 'PCCB Ceramic' },
    ],
    accent: '#34d399',
  },
  cockpit: {
    badge: 'Cockpit',
    title: 'Driver-Focused Interior',
    subtitle: 'Full Bucket · PDK Wheel · 918 DNA',
    body: 'The minimalist cabin strips out everything superfluous. A full carbon bucket seat places the driver precisely, a GT3-spec steering wheel puts every control at fingertip reach, and analogue dials tell the story at a glance.',
    stats: [
      { label: 'Seat Type',  value: 'Carbon Bucket' },
      { label: 'Display',    value: 'GT Sport Chrono' },
      { label: 'Wheel Dia.', value: '360 mm Sport' },
    ],
    accent: '#f472b6',
  },
};

const PlaygroundReviewPanel = ({ activeFeature }) => {
  const featureId = activeFeature?.id ?? null;
  const content = featureId ? REVIEW_CONTENT[featureId] : null;

  return (
    <AnimatePresence mode="wait">
      {content && (
        <motion.div
          key={featureId}
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="absolute left-6 top-1/2 -translate-y-1/2 z-50 w-[300px] pointer-events-none select-none hidden lg:block"
        >
          <div
            className="relative bg-black/70 backdrop-blur-xl border rounded-2xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.6)] overflow-hidden"
            style={{ borderColor: content.accent + '33' }}
          >
            {/* Glow blob */}
            <div
              className="absolute -top-12 -left-12 w-40 h-40 rounded-full opacity-20 blur-3xl pointer-events-none"
              style={{ background: content.accent }}
            />

            {/* Badge */}
            <div
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[10px] font-mono uppercase tracking-widest mb-4 border"
              style={{ color: content.accent, borderColor: content.accent + '44', background: content.accent + '11' }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ background: content.accent }}
              />
              {content.badge}
            </div>

            {/* Title */}
            <h2 className="text-white text-xl font-bold leading-tight mb-1">{content.title}</h2>
            <p className="text-white/40 text-xs font-mono mb-4 leading-relaxed">{content.subtitle}</p>

            {/* Divider */}
            <div className="h-px w-full mb-4" style={{ background: `linear-gradient(to right, ${content.accent}66, transparent)` }} />

            {/* Body copy */}
            <p className="text-white/70 text-sm leading-relaxed mb-6">{content.body}</p>

            {/* Stats */}
            <div className="grid grid-cols-3 gap-3">
              {content.stats.map((s) => (
                <div key={s.label} className="flex flex-col gap-1 bg-white/5 rounded-xl p-3">
                  <span className="font-mono text-[9px] uppercase tracking-widest text-white/40">{s.label}</span>
                  <span className="font-bold text-sm text-white leading-tight">{s.value}</span>
                </div>
              ))}
            </div>

            {/* Bottom accent bar */}
            <div
              className="absolute bottom-0 left-6 right-6 h-px"
              style={{ background: `linear-gradient(to right, transparent, ${content.accent}88, transparent)` }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PlaygroundReviewPanel;
