import React from 'react';
import Navbar from '../components/navbar/Navbar';
import Footer from '../components/Footer';
import { AboutSection } from '../components/ProfileCard';

const About = () => {
  return (
    <div className="bg-bg-primary min-h-screen overflow-x-hidden">
      <Navbar />

      {/* Page top padding to clear fixed navbar */}
      <div className="pt-[var(--navbar-height)]">
        <AboutSection />
      </div>

      <Footer />
    </div>
  );
};

export default About;