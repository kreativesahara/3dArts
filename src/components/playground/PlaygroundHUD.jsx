import React from 'react';

const PlaygroundHUD = () => (
  <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 pointer-events-none select-none">
    <div className="flex items-center gap-4 text-xs text-text-secondary/60 bg-bg-primary/40 backdrop-blur-md rounded-full px-5 py-2 border border-border-color/30">
      <span>🖱️ Orbit</span>
      <span className="w-px h-3 bg-border-color/40" />
      <span>⚙️ Scroll to Zoom</span>
      <span className="w-px h-3 bg-border-color/40" />
      <span>⇧ + Drag to Pan</span>
    </div>
  </div>
);

export default PlaygroundHUD;
