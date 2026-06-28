import React, { useState } from 'react';
import Navbar from '../components/navbar/Navbar';
import PlaygroundHeader from '../components/playground/PlaygroundHeader';
import PlaygroundHUD from '../components/playground/PlaygroundHUD';
import PlaygroundLoader from '../components/playground/PlaygroundLoader';
import PlaygroundSpecs from '../components/playground/PlaygroundSpecs';
import useGarageScene from '../three/playground/useGarageScene';

const Playground = () => {
  const [loadProgress, setLoadProgress] = useState(0);
  
  // The hook attaches to the canvas and reports loading progress back to us.
  const canvasRef = useGarageScene((progress) => setLoadProgress(progress));

  const isLoaded = loadProgress >= 100;

  return (
    <div className="w-screen overflow-x-hidden bg-bg-primary min-h-screen relative">
      <Navbar />
      
      {/* 3D Scene loader overlay */}
      <PlaygroundLoader progress={loadProgress} />

      {/* UI overlays — only animate in when loaded */}
      <PlaygroundHeader isLoaded={isLoaded} />
      <PlaygroundHUD isLoaded={isLoaded} />
      <PlaygroundSpecs isLoaded={isLoaded} />

      {/* Full-screen Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-screen m-0 border-0 rounded-none cursor-crosshair"
      />
    </div>
  );
};

export default Playground;
