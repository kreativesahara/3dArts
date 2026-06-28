import React from 'react';
import Navbar from '../components/navbar/Navbar';
import Footer from '../components/Footer';
import { AboutSection } from '../components/ProfileCard';
import HexagonBackground from '../components/HexagonBackground';

const About = () => {
  return (
    <div className="bg-bg-primary min-h-screen overflow-x-hidden relative">

      {/* ── Hexagon football grid background ── */}
      <HexagonBackground />

      <Navbar />

      {/* Page content sits above the canvas */}
      <div className="relative z-10 pt-[var(--navbar-height)]">
        <AboutSection />
      </div>

      <Footer />
    </div>
  );
};

export default About;