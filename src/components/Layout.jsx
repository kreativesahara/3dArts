import { Suspense, useState, useEffect, useRef } from 'react';
import { useOutlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import PageLoader from './PageLoader';
import { preloadRoute } from '../routes/pages';

const Layout = () => {
  const location = useLocation();
  const outlet = useOutlet();

  const [activeKey, setActiveKey] = useState(location.pathname);
  const [frozenOutlet, setFrozenOutlet] = useState(outlet);

  const targetLocation = useRef(location.pathname);
  const targetOutlet = useRef(outlet);

  // Keep refs updated with the latest intended route data
  useEffect(() => {
    targetLocation.current = location.pathname;
    targetOutlet.current = outlet;
  }, [location.pathname, outlet]);

  const timerRef = useRef(null);

  useEffect(() => {
    // If the URL changed but we haven't started the loader sequence yet
    if (location.pathname !== activeKey && activeKey !== 'loader') {
      setActiveKey('loader');
      // Use the transition time to fetch the next page's code (and,
      // for the playground, start streaming the car model).
      preloadRoute(location.pathname, { assets: true });
      
      // Clear any existing timer just in case
      if (timerRef.current) clearTimeout(timerRef.current);
      
      timerRef.current = setTimeout(() => {
        setFrozenOutlet(targetOutlet.current);
        setActiveKey(targetLocation.current);
      }, 1500);
    }
  }, [location.pathname, activeKey]);

  // Cleanup timer on unmount only
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // 3D Glass Door / Fold transition variants
  const pageVariants = {
    initial: {
      opacity: 0,
      rotateY: 90,
      z: -500,
      scale: 0.9,
    },
    enter: {
      opacity: 1,
      rotateY: 0,
      z: 0,
      scale: 1,
      transition: {
        duration: 0.8,
        ease: [0.16, 1, 0.3, 1], // easeOutExpo
      },
    },
    exit: {
      opacity: 0,
      rotateY: -90,
      z: -500,
      scale: 0.9,
      transition: {
        duration: 0.6,
        ease: [0.7, 0, 0.84, 0], // easeInExpo
      },
    },
  };

  return (
    <div style={{ perspective: '1200px', backgroundColor: '#0a0a0f', minHeight: '100vh', overflowX: 'hidden' }}>
      <AnimatePresence mode="wait">
        {activeKey === 'loader' ? (
          <PageLoader key="loader" />
        ) : (
          <motion.div
            key={activeKey}
            initial="initial"
            animate="enter"
            exit="exit"
            variants={pageVariants}
            style={{ transformOrigin: 'left center', width: '100%', minHeight: '100vh' }}
          >
            <Suspense fallback={<PageLoader />}>{frozenOutlet}</Suspense>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Layout;
