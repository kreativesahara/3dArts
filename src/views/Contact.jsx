import React, { useRef } from 'react';
import { useForm } from "react-hook-form";
import { motion, useInView } from 'framer-motion';
import Navbar from '../components/navbar/Navbar';
import Footer from '../components/Footer';
import MatrixBackground from '../components/MatrixBackground';

const Contact = () => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting }
  } = useForm({
    defaultValues: {
      firstname: "",
      lastname: "",
      email: "",
      message: "",
    }
  });

  const formRef = useRef(null);
  const isInView = useInView(formRef, { once: true, margin: '-50px' });

  const onSubmit = async (data) => {
    // Simulate a network request
    await new Promise(resolve => setTimeout(resolve, 1500));
    alert("Message transmitted to the mainframe:\\n\\n" + JSON.stringify(data, null, 2));
    reset();
  };

  return (
    <div className="bg-bg-primary min-h-screen relative overflow-x-hidden flex flex-col">
      <Navbar />
      
      {/* Interactive Matrix Underlay */}
      <MatrixBackground />

      {/* Main Content Wrapper */}
      <div className="flex-1 relative z-10 flex flex-col justify-center pt-[var(--navbar-height)]">
        
        {/* Header */}
        <div className="pt-12 pb-6 md:pt-16 text-center pointer-events-none">
          <motion.span 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="font-mono text-xs text-accent-secondary uppercase tracking-[0.2em] block mb-2"
          >
            Open Comms
          </motion.span>
          <motion.h1 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            className="text-[clamp(2.5rem,5vw,4rem)] font-black text-text-primary px-6 leading-none"
          >
            Initiate{' '}
            <span className="bg-gradient-to-r from-accent-primary to-accent-secondary bg-clip-text text-transparent">
              Contact
            </span>
          </motion.h1>
        </div>
        
        {/* Glassmorphism Form Container */}
        <main className="flex justify-center items-center px-6 py-8 md:py-12 w-full max-w-[600px] mx-auto">
          <motion.form 
            ref={formRef}
            initial={{ opacity: 0, scale: 0.95, y: 30 }}
            animate={isInView ? { opacity: 1, scale: 1, y: 0 } : {}}
            transition={{ duration: 0.6, ease: [0.4, 0, 0.2, 1] }}
            className="relative bg-[rgba(10,10,15,0.7)] backdrop-blur-2xl border border-border-color rounded-2xl p-8 md:p-10 shadow-[0_30px_80px_rgba(0,0,0,0.6)] w-full flex flex-col gap-6"
            onSubmit={handleSubmit(onSubmit)}
          >
            {/* Ambient inner glow for the form card */}
            <div className="absolute inset-0 rounded-2xl border border-white/[0.03] pointer-events-none" />
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-3/4 h-px bg-gradient-to-r from-transparent via-accent-primary/50 to-transparent" />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* First Name */}
              <div className="flex flex-col gap-2 relative">
                <label className="text-text-secondary text-[0.65rem] font-mono tracking-widest uppercase ml-1">First Name</label>
                <input 
                  {...register("firstname", { required: true, maxLength: 30 })} 
                  className="bg-surface-glass border border-border-color rounded-lg px-4 py-3.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary focus:bg-bg-elevated transition-all duration-base placeholder-text-muted/50"
                  placeholder="Neo"
                />
                {errors.firstname && <span className="absolute -bottom-5 left-1 text-[#ff4b4b] text-[0.65rem] font-medium font-mono">Required field</span>}
              </div>

              {/* Last Name */}
              <div className="flex flex-col gap-2 relative">
                <label className="text-text-secondary text-[0.65rem] font-mono tracking-widest uppercase ml-1">Last Name</label>
                <input 
                  {...register("lastname", { required: true, maxLength: 30 })} 
                  className="bg-surface-glass border border-border-color rounded-lg px-4 py-3.5 text-sm text-text-primary focus:outline-none focus:border-accent-secondary focus:bg-bg-elevated transition-all duration-base placeholder-text-muted/50"
                  placeholder="Anderson"
                />
                {errors.lastname && <span className="absolute -bottom-5 left-1 text-[#ff4b4b] text-[0.65rem] font-medium font-mono">Required field</span>}
              </div>
            </div>

            {/* Email Address */}
            <div className="flex flex-col gap-2 relative mt-2">
              <label className="text-text-secondary text-[0.65rem] font-mono tracking-widest uppercase ml-1">Email Address</label>
              <input 
                {...register("email", { required: true, pattern: /^\S+@\S+$/i })} 
                className="bg-surface-glass border border-border-color rounded-lg px-4 py-3.5 text-sm text-text-primary focus:outline-none focus:border-accent-primary focus:bg-bg-elevated transition-all duration-base placeholder-text-muted/50"
                placeholder="neo@matrix.net"
              />
              {errors.email && <span className="absolute -bottom-5 left-1 text-[#ff4b4b] text-[0.65rem] font-medium font-mono">Valid email required</span>}
            </div>

            {/* Message Box */}
            <div className="flex flex-col gap-2 relative mt-2">
              <label className="text-text-secondary text-[0.65rem] font-mono tracking-widest uppercase ml-1">Message</label>
              <textarea 
                {...register("message", { required: true, minLength: 10 })} 
                className="bg-surface-glass border border-border-color rounded-lg px-4 py-3.5 text-sm text-text-primary focus:outline-none focus:border-accent-secondary focus:bg-bg-elevated transition-all duration-base placeholder-text-muted/50 min-h-[140px] resize-y"
                placeholder="What is the matrix?"
              />
              {errors.message && <span className="absolute -bottom-5 left-1 text-[#ff4b4b] text-[0.65rem] font-medium font-mono">Message must be at least 10 chars</span>}
            </div>

            {/* Submit Button */}
            <button 
              type="submit" 
              disabled={isSubmitting}
              className="group relative w-full overflow-hidden rounded-lg bg-surface-glass border border-border-hover py-4 mt-6 transition-all duration-300 hover:border-accent-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {/* Button gradient hover fill */}
              <div className="absolute inset-0 bg-gradient-to-r from-accent-primary to-accent-secondary opacity-0 group-hover:opacity-10 transition-opacity duration-300" />
              
              <span className="relative z-10 flex items-center justify-center gap-2 font-mono text-sm font-bold text-text-primary tracking-widest uppercase group-hover:text-accent-secondary transition-colors duration-300">
                {isSubmitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-accent-secondary border-t-transparent rounded-full animate-spin" />
                    Transmitting...
                  </>
                ) : (
                  <>
                    Transmit Signal
                    <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                  </>
                )}
              </span>
            </button>
          </motion.form>
        </main>
      </div>
      
      {/* Footer pinned to bottom */}
      <div className="relative z-10 mt-auto">
        <Footer />
      </div>
    </div>
  );
};

export default Contact;