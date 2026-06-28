import React, { useState, useCallback } from 'react';
import Navbar from '../components/navbar/Navbar';
import PlaygroundHeader from '../components/playground/PlaygroundHeader';
import PlaygroundHUD from '../components/playground/PlaygroundHUD';
import PlaygroundLoader from '../components/playground/PlaygroundLoader';
import PlaygroundSpecs from '../components/playground/PlaygroundSpecs';
import PlaygroundControls from '../components/playground/PlaygroundControls';
import GarageToolbar from '../components/playground/GarageToolbar';
import PlaygroundReviewController from '../components/playground/PlaygroundReviewController';
import useGarageScene from '../three/playground/useGarageScene';

const Playground = () => {
  const [loadProgress, setLoadProgress] = useState(0);
  const [activeFeature, setActiveFeature] = useState(null);
  const [speedRatio, setSpeedRatio] = useState(0);
  const [cameraView, setCameraView] = useState('drive');

  // Stable callback — avoids re-creating the hook effect
  const handleSpeed = useCallback((ratio) => setSpeedRatio(ratio), []);

  const { canvasRef, api } = useGarageScene(
    (progress) => setLoadProgress(progress),
    handleSpeed,
  );

  const isLoaded = loadProgress >= 100;

  return (
    <div className="w-screen overflow-x-hidden bg-bg-primary min-h-screen relative">
      <Navbar />

      {/* 3D Scene loader overlay */}
      <PlaygroundLoader progress={loadProgress} />

      {/* UI overlays — only animate in when loaded */}
      <PlaygroundHeader isLoaded={isLoaded} />

      {/* Live speedometer HUD — drive mode only */}
      {cameraView === 'drive' && (
        <PlaygroundHUD isLoaded={isLoaded} speedRatio={speedRatio} />
      )}

      {/* Specs panel: visible only in non-drive camera views and when not reviewing a feature */}
      {cameraView !== 'drive' && !activeFeature && <PlaygroundSpecs isLoaded={isLoaded} />}

      {/* Right side: Camera view angles only */}
      <div className="absolute top-24 right-6 z-50 pointer-events-auto">
        <PlaygroundControls
          isLoaded={isLoaded}
          api={api}
          activeView={cameraView}
          onViewChange={setCameraView}
        />
      </div>

      {/* Left column: hidden in drive mode */}
      {cameraView !== 'drive' && (
        <div className="absolute top-24 left-6 z-50 flex flex-col gap-4 pointer-events-auto">
          <PlaygroundReviewController
            api={api}
            isLoaded={isLoaded}
            activeFeature={activeFeature}
            onFeatureChange={setActiveFeature}
          />
          <GarageToolbar isLoaded={isLoaded} api={api} className="mt-[50px]" />
        </div>
      )}

      {/* Full-screen Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-screen m-0 border-0 rounded-none cursor-crosshair"
      />
    </div>
  );
};

export default Playground;
