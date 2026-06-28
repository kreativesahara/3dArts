import React, { useState } from 'react';
import Navbar from '../components/navbar/Navbar';
import PlaygroundHeader from '../components/playground/PlaygroundHeader';
import PlaygroundHUD from '../components/playground/PlaygroundHUD';
import PlaygroundLoader from '../components/playground/PlaygroundLoader';
import PlaygroundSpecs from '../components/playground/PlaygroundSpecs';
import PlaygroundControls from '../components/playground/PlaygroundControls';
import PlaygroundReviewController from '../components/playground/PlaygroundReviewController';
import useGarageScene from '../three/playground/useGarageScene';

const Playground = () => {
  const [loadProgress, setLoadProgress] = useState(0);
  const [activeFeature, setActiveFeature] = useState(null);

  // The hook attaches to the canvas, reports loading progress back to us, and returns an API.
  const { canvasRef, api } = useGarageScene((progress) => setLoadProgress(progress));

  const isLoaded = loadProgress >= 100;

  return (
    <div className="w-screen overflow-x-hidden bg-bg-primary min-h-screen relative">
      <Navbar />

      {/* 3D Scene loader overlay */}
      <PlaygroundLoader progress={loadProgress} />

      {/* UI overlays — only animate in when loaded */}
      <PlaygroundHeader isLoaded={isLoaded} />
      <PlaygroundHUD isLoaded={isLoaded} />

      {/* Specs panel hidden while reviewing a feature */}
      {!activeFeature && <PlaygroundSpecs isLoaded={isLoaded} />}

      {/* Camera view toolbar — right side, above specs */}
      <PlaygroundControls isLoaded={isLoaded} api={api} />

      {/* Review controller — top-left: vertical buttons + adjacent detail card */}
      <PlaygroundReviewController
        api={api}
        isLoaded={isLoaded}
        activeFeature={activeFeature}
        onFeatureChange={setActiveFeature}
      />

      {/* Full-screen Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-screen m-0 border-0 rounded-none cursor-crosshair"
      />
    </div>
  );
};

export default Playground;


