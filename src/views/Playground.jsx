import { useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navbar/Navbar';
import PlaygroundHeader from '../components/playground/PlaygroundHeader';
import PlaygroundHUD from '../components/playground/PlaygroundHUD';
import PlaygroundLoader from '../components/playground/PlaygroundLoader';
import PlaygroundSpecs from '../components/playground/PlaygroundSpecs';
import PlaygroundControls from '../components/playground/PlaygroundControls';
import GarageToolbar from '../components/playground/GarageToolbar';
import CarSlotsPanel from '../components/playground/CarSlotsPanel';
import PlaygroundReviewController from '../components/playground/PlaygroundReviewController';
import CarElectricsPanel from '../components/playground/CarElectricsPanel';
import useGarageScene from '../three/playground/useGarageScene';
import { CAR_SLOTS } from '../three/playground/carSlots';

const INITIAL_LOAD = { phase: 'downloading', loaded: 0, total: 0 };

const Playground = () => {
  const [loadState, setLoadState] = useState(INITIAL_LOAD);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [activeFeature, setActiveFeature] = useState(null);
  const [cameraView, setCameraView] = useState('front');
  const [cameraMode, setCameraMode] = useState('intro');
  const [panelsOpen, setPanelsOpen] = useState(false); // phones: panels collapsed by default
  const [pickedSlot, setPickedSlot] = useState(null);
  const [hoveredSlot, setHoveredSlot] = useState(null);
  const [restoredBuild, setRestoredBuild] = useState(null);

  const handleSlotPick = useCallback((slotId) => {
    setPickedSlot({ slotId, at: Date.now() });
  }, []);

  const { canvasRef, api } = useGarageScene({
    reloadKey: attempt,
    onLoadState: setLoadState,
    onError: setError,
    onCameraModeChange: setCameraMode,
    onSlotPick: handleSlotPick,
    onSlotHover: setHoveredSlot,
    onBuildRestored: setRestoredBuild,
  });

  const retry = useCallback(() => {
    setError(null);
    setLoadState(INITIAL_LOAD);
    setActiveFeature(null);
    setCameraView('front');
    setAttempt((n) => n + 1);
  }, []);

  const handleViewChange = useCallback((view) => {
    setCameraView(view);
    if (view === 'drive') setActiveFeature(null);
  }, []);

  const isLoaded = loadState.phase === 'ready' && !error;
  const isDriving = cameraView === 'drive';

  return (
    <div className="w-screen overflow-x-hidden bg-bg-primary min-h-screen relative">
      <Navbar />

      {/* 3D scene loader overlay */}
      {!error && <PlaygroundLoader {...loadState} />}

      {/* Load / WebGL failure */}
      {error && (
        <div role="alert" className="absolute inset-0 z-50 flex items-center justify-center bg-bg-primary/95 backdrop-blur-md p-6">
          <div className="max-w-md text-center flex flex-col items-center gap-4">
            <span className="font-mono text-xs text-accent-secondary uppercase tracking-[0.3em]">Garage offline</span>
            <h2 className="text-2xl md:text-3xl font-extrabold text-text-primary">
              {error.kind === 'webgl' ? 'Your browser can’t run WebGL' : 'The car didn’t make it in'}
            </h2>
            <p className="text-text-secondary text-sm">
              {error.kind === 'webgl'
                ? 'Try enabling hardware acceleration, or open this page in a recent Chrome, Edge, Firefox or Safari.'
                : 'The 3D model failed to download. Check your connection and try again.'}
            </p>
            <div className="flex gap-3 mt-2">
              {error.kind !== 'webgl' && (
                <button
                  onClick={retry}
                  className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold text-sm hover:brightness-90 transition"
                >
                  Retry
                </button>
              )}
              <Link to="/" className="px-5 py-2.5 rounded-xl border border-white/20 text-white/80 text-sm hover:bg-white/10 transition">
                Back home
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* UI overlays — only animate in when loaded */}
      <PlaygroundHeader isLoaded={isLoaded} api={api} />

      {/* Live speedometer HUD — drive mode only */}
      {isDriving && <PlaygroundHUD isLoaded={isLoaded} api={api} />}

      {/* Electrics: indicators, hazards, lights, doors (all modes) */}
      <CarElectricsPanel isLoaded={isLoaded} api={api} raised={isDriving} />

      {/* Specs panel: visible only in non-drive camera views and when not reviewing a feature */}
      {!isDriving && !activeFeature && <PlaygroundSpecs isLoaded={isLoaded} api={api} />}

      {/* Right side: camera view angles */}
      <div className="absolute top-24 right-6 z-50 pointer-events-auto">
        <PlaygroundControls isLoaded={isLoaded} api={api} activeView={cameraView} onViewChange={handleViewChange} />
      </div>

      {/* Left column: hidden in drive mode */}
      {!isDriving && isLoaded && (
        <button
          onClick={() => setPanelsOpen((o) => !o)}
          aria-expanded={panelsOpen}
          aria-controls="garage-panels"
          className="md:hidden absolute bottom-6 left-6 z-50 px-4 py-2.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-white text-sm font-semibold shadow-lg"
        >
          {panelsOpen ? '✕ Close' : '☰ Studio'}
        </button>
      )}
      {!isDriving && (
        <div
          id="garage-panels"
          className={`absolute top-24 left-6 z-50 flex-col gap-3 pointer-events-auto max-h-[calc(100vh-7rem)] overflow-y-auto overscroll-contain pr-1
            ${panelsOpen ? 'flex' : 'hidden'} md:flex`}
        >
          <PlaygroundReviewController
            api={api}
            isLoaded={isLoaded}
            activeFeature={activeFeature}
            onFeatureChange={setActiveFeature}
          />
          <GarageToolbar
            isLoaded={isLoaded}
            api={api}
            buildState={restoredBuild}
            turntableActive={cameraMode === 'turntable'}
          />
          <CarSlotsPanel
            isLoaded={isLoaded}
            api={api}
            externalSlotPick={pickedSlot}
            restoredBuild={restoredBuild}
            onBuildApply={setRestoredBuild}
          />
        </div>
      )}

      {/* Hover part indicator */}
      {isLoaded && !isDriving && hoveredSlot && (
        <div className="pointer-events-none select-none fixed bottom-20 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-cyan-400/45 text-cyan-200 font-mono text-[11px] tracking-wide shadow-lg">
          Click to edit · <span className="text-white font-semibold">{CAR_SLOTS[hoveredSlot]?.label || hoveredSlot}</span>
        </div>
      )}

      {/* Full-screen canvas */}
      <canvas
        ref={canvasRef}
        aria-label="Interactive 3D garage with a Porsche 911 GT4. Use the panels to change views, or choose Drive and use WASD or the arrow keys. Q and E indicators, H hazards, L lights, Z and C doors."
        className="block w-full h-screen m-0 border-0 rounded-none cursor-crosshair touch-none"
      />
    </div>
  );
};

export default Playground;
