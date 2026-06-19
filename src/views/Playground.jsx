import React from 'react';
import Navbar from '../components/navbar/Navbar';
import PlaygroundHeader from '../components/playground/PlaygroundHeader';
import PlaygroundHUD from '../components/playground/PlaygroundHUD';
import useGarageScene from '../three/playground/useGarageScene';

const Playground = () => {
  const canvasRef = useGarageScene();

  return (
    <div className="w-screen overflow-x-hidden bg-bg-primary min-h-screen relative">
      <Navbar />
      <PlaygroundHeader />
      <PlaygroundHUD />

      {/* Full-screen Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-screen m-0 border-0 rounded-none cursor-crosshair"
      />
    </div>
  );
};

export default Playground;
