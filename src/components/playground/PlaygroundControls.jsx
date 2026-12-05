const views = [
  { id: 'drive', label: 'Drive' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'storage', label: 'Storage' },
];

const PlaygroundControls = ({ api, isLoaded, activeView, onViewChange }) => {
  if (!isLoaded) return null;

  const handleViewClick = (viewId) => {
    onViewChange(viewId);
    if (api.current && api.current.setCameraView) {
      api.current.setCameraView(viewId);
    }
  };

  return (
    <div className="absolute top-24 right-6 z-50 bg-black/60 backdrop-blur-md border border-white/10 rounded-2xl p-4 flex flex-col gap-2 animate-fade-in pointer-events-auto shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
      {/* Camera Views */}
      <h3 className="text-white/60 text-xs font-mono uppercase tracking-wider mb-1">Camera View</h3>
      <div className="flex flex-col gap-2 bg-white/5 p-1 rounded-xl">
        {views.map((v) => (
          <button
            key={v.id}
            onClick={() => handleViewClick(v.id)}
            aria-pressed={activeView === v.id}
            className={`px-4 py-2 rounded-lg text-sm text-left transition-all duration-300 ${activeView === v.id ? 'bg-white text-black font-semibold' : 'text-white/80 hover:bg-white/10'}`}
          >
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export default PlaygroundControls;
