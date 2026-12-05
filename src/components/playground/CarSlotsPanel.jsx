import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { CAR_SLOTS, CUSTOMIZABLE_SLOTS } from '../../three/playground/carSlots';
import { isModelCached } from '../../three/playground/modelCache';
import {
  deleteStoredPart,
  listStoredParts,
  parseUploadedPart,
  saveStoredPart,
} from '../../three/playground/partStorage';

const formatBytes = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const UPLOADABLE_SLOTS = Object.values(CAR_SLOTS).map((s) => ({ id: s.id, label: s.label }));

const BUILTIN_STORAGE_CATALOG = [
  { slotId: 'headlamp_L', equipSlots: ['headlamp_L', 'headlamp_R'], versionId: 'gt_yellow', title: 'GT Yellow DRL Headlamps' },
  { slotId: 'taillamp_L', equipSlots: ['taillamp_L', 'taillamp_R'], versionId: 'smoked_exclusive', title: 'Smoked Exclusive Taillamps' },
  { slotId: 'wing', equipSlots: ['wing'], versionId: 'track_high', title: 'Track High-Mount Wing' },
  { slotId: 'front_bumper', equipSlots: ['front_bumper'], versionId: 'carbon_aero', title: 'Carbon Aero Bumper' },
  { slotId: 'bonnet', equipSlots: ['bonnet'], versionId: 'painted', title: 'Body-Color Hood' },
  { slotId: 'wheel_FL', equipSlots: ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'], versionId: 'satin_gold', title: 'Satin Aurum Wheels' },
  { slotId: 'caliper_FL', equipSlots: ['caliper_FL', 'caliper_FR', 'caliper_RL', 'caliper_RR'], versionId: 'pccb_yellow', title: 'PCCB Yellow Calipers' },
];

const CarSlotsPanel = ({ api, isLoaded }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('slots'); // 'slots' | 'storage'
  const [activeGroupId, setActiveGroupId] = useState(CUSTOMIZABLE_SLOTS[0].id);
  const [versions, setVersions] = useState({});
  const [loading, setLoading] = useState(null); // { label, loaded, total }
  const [storedParts, setStoredParts] = useState([]);
  const [uploadSlotId, setUploadSlotId] = useState('front_bumper');
  const [autoFit, setAutoFit] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isLoaded) return;
    const v = api.current?.getSlotVersions?.();
    if (v) setVersions(v);
    listStoredParts().then(setStoredParts);
  }, [api, isLoaded]);

  if (!isLoaded) return null;

  const group = CUSTOMIZABLE_SLOTS.find((g) => g.id === activeGroupId) || CUSTOMIZABLE_SLOTS[0];
  const primarySlot = CAR_SLOTS[group.slots[0]];
  if (!primarySlot) return null;

  const currentVersionId = versions[primarySlot.id] || primarySlot.defaultVersion;

  const pickVersion = async (versionId) => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    const targetSlots = group.slots;
    const partTotals = targetSlots.map((id) => CAR_SLOTS[id]?.versions.find((v) => v.id === versionId)?.bytes || 0);
    const knownTotal = partTotals.reduce((a, b) => a + b, 0);

    setLoading({ label: `${group.id}:${versionId}`, loaded: 0, total: knownTotal });
    try {
      const doneBytes = new Array(targetSlots.length).fill(0);
      await Promise.all(
        targetSlots.map((slotId, idx) =>
          api.current?.setSlotVersion?.(slotId, versionId, ({ loaded, total }) => {
            doneBytes[idx] = total > 0 ? Math.min(loaded, total) : loaded;
            const loadedSum = doneBytes.reduce((a, b) => a + b, 0);
            setLoading((prev) => (prev ? { ...prev, loaded: loadedSum, total: knownTotal || total } : prev));
          })
        )
      );
      const updated = api.current?.getSlotVersions?.();
      if (updated) setVersions(updated);
    } catch {
      setErrorMsg('Failed to load part file.');
    } finally {
      setLoading(null);
    }
  };

  const previewBuiltIn = async (slotId, versionId, label) => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    const total = CAR_SLOTS[slotId]?.versions.find((v) => v.id === versionId)?.bytes || 0;
    setLoading({ label: `preview:${slotId}:${versionId}`, loaded: 0, total });
    try {
      await api.current?.previewStoragePart?.(
        { slotId, versionId, focus: true },
        ({ loaded, total: t }) => setLoading((prev) => (prev ? { ...prev, loaded, total: total || t } : prev))
      );
      setStatusMsg(`Inspecting ${label} on Storage Pedestal`);
    } catch {
      setErrorMsg('Failed to load part preview.');
    } finally {
      setLoading(null);
    }
  };

  const handleUploadFile = async (file) => {
    if (!file || loading) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setErrorMsg('Please upload a .glb or .gltf 3D part file.');
      return;
    }
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: `upload:${file.name}`, loaded: file.size * 0.5, total: file.size });
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseUploadedPart(buffer, { slotId: uploadSlotId, autoFit, fileName: file.name });
      const record = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name.replace(/\.(glb|gltf)$/i, ''),
        fileName: file.name,
        slotId: uploadSlotId,
        bytes: buffer.byteLength,
        size: parsed.size,
        meshCount: parsed.meshCount,
        autoFit,
        createdAt: Date.now(),
        buffer,
      };
      await saveStoredPart(record);
      setStoredParts((prev) => [record, ...prev]);
      await api.current?.refreshStorageRack?.();
      await api.current?.previewStoragePart?.({
        slotId: record.slotId,
        buffer: record.buffer,
        autoFit: record.autoFit,
        fileName: record.fileName,
        focus: true,
      });
      setStatusMsg(`Stored "${record.name}" on rack (${formatBytes(record.bytes)})`);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not parse uploaded 3D part.');
    } finally {
      setLoading(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleMountCustom = async (item) => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: `mount:${item.id}`, loaded: item.bytes, total: item.bytes });
    try {
      const ok = await api.current?.mountUploadedPart?.(item);
      if (ok) {
        const updated = api.current?.getSlotVersions?.();
        if (updated) setVersions(updated);
        setStatusMsg(`Mounted "${item.name}" to ${CAR_SLOTS[item.slotId]?.label || item.slotId}`);
      } else {
        setErrorMsg('Unable to mount uploaded part onto slot.');
      }
    } catch {
      setErrorMsg('Failed to mount uploaded part.');
    } finally {
      setLoading(null);
    }
  };

  const handleViewCustom = async (item) => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    await api.current?.previewStoragePart?.({
      slotId: item.slotId,
      buffer: item.buffer,
      autoFit: item.autoFit,
      fileName: item.fileName,
      focus: true,
    });
    setStatusMsg(`Inspecting "${item.name}" in Storage Bay`);
  };

  const handleExportActiveSlot = async () => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: `export:${primarySlot.id}`, loaded: 50, total: 100 });
    try {
      const targetIds = group.slots;
      let lastRes = null;
      for (let i = 0; i < targetIds.length; i++) {
        const res = await api.current?.exportSlotPart?.(targetIds[i]);
        if (res) lastRes = res;
        setLoading({ label: `export:${primarySlot.id}`, loaded: i + 1, total: targetIds.length });
      }
      if (lastRes) {
        setStatusMsg(
          targetIds.length > 1
            ? `Exported ${targetIds.length} ${group.label} .GLB files`
            : `Exported ${lastRes.fileName} (${formatBytes(lastRes.bytes)})`
        );
      } else {
        setErrorMsg('No mounted 3D mesh in this slot to export.');
      }
    } catch {
      setErrorMsg('Failed to export slot as .GLB.');
    } finally {
      setLoading(null);
    }
  };

  const handleExportFullCar = async () => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: 'export:car', loaded: 50, total: 100 });
    try {
      const res = await api.current?.exportFullCar?.();
      if (res) setStatusMsg(`Exported ${res.fileName} (${formatBytes(res.bytes)})`);
      else setErrorMsg('Car model unavailable to export.');
    } catch {
      setErrorMsg('Failed to export full build.');
    } finally {
      setLoading(null);
    }
  };

  const handleDeleteCustom = async (id) => {
    await deleteStoredPart(id);
    setStoredParts((prev) => prev.filter((p) => p.id !== id));
    await api.current?.refreshStorageRack?.();
    setStatusMsg('Removed part from garage storage.');
  };

  const progressPct =
    loading && loading.total > 0 ? Math.min(100, Math.round((loading.loaded / loading.total) * 100)) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, x: 30 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.7, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
      className="bg-black/65 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)] w-64 select-none"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-1 text-left"
      >
        <span className="text-white/40 text-[9px] font-mono uppercase tracking-widest">
          Parts & Storage · <span className="text-white/75">{storedParts.length > 0 ? `${storedParts.length} Saved` : 'Bay B'}</span>
        </span>
        <span className="font-mono text-[10px] text-white/60">{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div className="mt-2.5 flex flex-col gap-2.5">
          {/* Slots / Storage tabs */}
          <div className="grid grid-cols-2 gap-1 bg-white/5 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setTab('slots');
                setErrorMsg('');
              }}
              className={`py-1.5 rounded-lg text-[11px] font-semibold transition
                ${tab === 'slots' ? 'bg-white text-black' : 'text-white/70 hover:text-white'}`}
            >
              Slots
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('storage');
                setErrorMsg('');
              }}
              className={`py-1.5 rounded-lg text-[11px] font-semibold transition
                ${tab === 'storage' ? 'bg-white text-black' : 'text-white/70 hover:text-white'}`}
            >
              Storage ({storedParts.length})
            </button>
          </div>

          {tab === 'slots' && (
            <>
              <div className="grid grid-cols-2 gap-1">
                {CUSTOMIZABLE_SLOTS.map((g) => {
                  const s = CAR_SLOTS[g.slots[0]];
                  const activeVer = versions[g.slots[0]] || s?.defaultVersion;
                  const customized = activeVer && activeVer !== s?.defaultVersion;
                  const selected = g.id === group.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setActiveGroupId(g.id);
                        setErrorMsg('');
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium text-left truncate border transition
                        ${selected
                          ? 'bg-white text-black border-white font-semibold'
                          : customized
                            ? 'bg-accent-secondary/15 border-accent-secondary/40 text-cyan-200 hover:bg-accent-secondary/25'
                            : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10 hover:text-white'}`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>

              <div className="px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 font-mono text-[9px] text-white/45 flex flex-col gap-0.5">
                <div className="flex justify-between">
                  <span>MOUNT</span>
                  <span className="text-white/70">[{primarySlot.mount.map((n) => n.toFixed(2)).join(', ')}] m</span>
                </div>
                <div className="flex justify-between">
                  <span>SIZE</span>
                  <span className="text-white/70">{primarySlot.size.map((n) => n.toFixed(2)).join(' × ')} m</span>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                {primarySlot.versions.map((ver) => {
                  const isCurrent = currentVersionId === ver.id;
                  const isBusy = loading?.label === `${group.id}:${ver.id}`;
                  const cached = !ver.url || isModelCached(ver.url);
                  const multiCount = group.slots.length;
                  const sizeBytes = multiCount > 1
                    ? group.slots.reduce((s, id) => s + (CAR_SLOTS[id]?.versions.find((v) => v.id === ver.id)?.bytes || 0), 0)
                    : ver.bytes;

                  return (
                    <div key={ver.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!!loading}
                        onClick={() => pickVersion(ver.id)}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs transition
                          ${isCurrent
                            ? 'bg-white/15 border-white/45 text-white font-semibold'
                            : 'bg-black/40 border-white/10 text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-50'}`}
                      >
                        <span className="truncate">{ver.label}</span>
                        <span className="font-mono text-[9px] text-white/50 flex-shrink-0">
                          {isBusy
                            ? `${progressPct}%`
                            : ver.url === null
                              ? 'NONE'
                              : cached
                                ? `${formatBytes(sizeBytes)} · READY`
                                : formatBytes(sizeBytes)}
                        </span>
                      </button>
                      {ver.url && (
                        <>
                          <a
                            href={ver.url}
                            download={`${primarySlot.id}-${ver.id}.glb`}
                            title="Download stock/variant .GLB file"
                            aria-label={`Download ${ver.label} GLB`}
                            className="px-2 py-2 rounded-xl border border-white/10 bg-black/40 text-white/60 hover:text-white hover:border-white/30 text-[10px] font-mono transition"
                          >
                            ↓
                          </a>
                          <button
                            type="button"
                            disabled={!!loading}
                            onClick={() => previewBuiltIn(primarySlot.id, ver.id, ver.label)}
                            title="Inspect in Storage Bay"
                            aria-label={`View ${ver.label} in Storage Bay`}
                            className="px-2 py-2 rounded-xl border border-white/10 bg-black/40 text-white/60 hover:text-cyan-200 hover:border-cyan-400/40 text-[10px] font-mono transition"
                          >
                            BAY
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
                <button
                  type="button"
                  disabled={!!loading}
                  onClick={handleExportActiveSlot}
                  title="Export currently mounted slot geometry & paint as .GLB"
                  className="py-1.5 px-2 rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white hover:text-black font-mono text-[10px] font-semibold transition disabled:opacity-50"
                >
                  Export Slot .GLB
                </button>
                <button
                  type="button"
                  disabled={!!loading}
                  onClick={handleExportFullCar}
                  title="Export entire custom car build as .GLB"
                  className="py-1.5 px-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 font-mono text-[10px] font-semibold transition disabled:opacity-50"
                >
                  Export Car .GLB
                </button>
              </div>
            </>
          )}

          {tab === 'storage' && (
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => api.current?.setCameraView?.('storage')}
                className="w-full py-1.5 px-2.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25 font-mono text-[10px] uppercase tracking-wider transition"
              >
                Focus Garage Storage Bay
              </button>

              {/* Upload section */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleUploadFile(e.dataTransfer?.files?.[0]);
                }}
                className={`p-2 rounded-xl border border-dashed transition flex flex-col gap-1.5
                  ${dragOver ? 'border-cyan-400 bg-cyan-500/15' : 'border-white/20 bg-white/[0.03]'}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <label htmlFor="upload-slot-select" className="font-mono text-[9px] text-white/45 uppercase">
                    Slot
                  </label>
                  <select
                    id="upload-slot-select"
                    value={uploadSlotId}
                    onChange={(e) => setUploadSlotId(e.target.value)}
                    className="flex-1 bg-black/80 border border-white/15 rounded-lg px-1.5 py-1 text-[11px] text-white focus:outline-none focus:border-cyan-400"
                  >
                    {UPLOADABLE_SLOTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-1.5 text-[10px] text-white/65 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFit}
                    onChange={(e) => setAutoFit(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Auto-fit uploaded size to slot
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  onChange={(e) => handleUploadFile(e.target.files?.[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!!loading}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-1.5 rounded-lg bg-white text-black font-semibold text-[11px] hover:brightness-90 disabled:opacity-50 transition"
                >
                  + Upload Part (.GLB / .GLTF)
                </button>
              </div>

              {/* Uploaded custom parts */}
              {storedParts.length > 0 && (
                <div className="flex flex-col gap-1 max-h-40 overflow-y-auto pr-0.5">
                  <span className="font-mono text-[9px] text-white/40 uppercase tracking-wider px-0.5">
                    Uploaded Storage ({storedParts.length})
                  </span>
                  {storedParts.map((item) => {
                    const mounted = versions[item.slotId] === `custom:${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className={`p-2 rounded-xl border text-xs flex flex-col gap-1.5
                          ${mounted ? 'bg-cyan-500/15 border-cyan-400/50' : 'bg-black/45 border-white/10'}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-medium text-white truncate">{item.name}</span>
                          <span className="font-mono text-[9px] text-white/45 flex-shrink-0">{formatBytes(item.bytes)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[9px] font-mono text-white/50">
                          <span className="truncate">{CAR_SLOTS[item.slotId]?.label || item.slotId}</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => handleViewCustom(item)}
                              className="px-1.5 py-0.5 rounded border border-white/15 text-white/75 hover:text-cyan-200"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMountCustom(item)}
                              className="px-1.5 py-0.5 rounded border border-white/15 bg-white/10 text-white hover:bg-white hover:text-black"
                            >
                              {mounted ? 'Mounted' : 'Mount'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const b = api.current?.exportStoredPart?.(item);
                                if (b) setStatusMsg(`Exported "${item.name}.glb"`);
                              }}
                              className="px-1.5 py-0.5 rounded border border-white/15 text-white/75 hover:text-white"
                            >
                              GLB
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustom(item.id)}
                              aria-label={`Delete ${item.name}`}
                              className="px-1.5 py-0.5 rounded border border-red-400/25 text-red-300/80 hover:bg-red-500/20"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Built-in spares in storage */}
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[9px] text-white/40 uppercase tracking-wider px-0.5">
                  3D Rack Spares (Download / Equip)
                </span>
                {BUILTIN_STORAGE_CATALOG.map((sp) => {
                  const glbUrl = CAR_SLOTS[sp.slotId]?.versions.find((v) => v.id === sp.versionId)?.url;
                  return (
                    <div
                      key={`${sp.slotId}-${sp.versionId}`}
                      className="px-2 py-1.5 rounded-lg bg-black/40 border border-white/10 flex items-center justify-between gap-1 text-[10px]"
                    >
                      <span className="text-white/75 truncate">{sp.title}</span>
                      <div className="flex gap-1 font-mono text-[9px]">
                        <button
                          type="button"
                          disabled={!!loading}
                          onClick={() => previewBuiltIn(sp.slotId, sp.versionId, sp.title)}
                          className="px-1.5 py-0.5 rounded border border-white/15 text-white/70 hover:text-cyan-200"
                        >
                          View
                        </button>
                        {glbUrl && (
                          <a
                            href={glbUrl}
                            download={`${sp.slotId}-${sp.versionId}.glb`}
                            title="Download 3D GLB part file"
                            className="px-1.5 py-0.5 rounded border border-white/15 text-white/70 hover:text-white"
                          >
                            GLB
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={!!loading}
                          onClick={() =>
                            Promise.all(
                              sp.equipSlots.map((id) => api.current?.setSlotVersion?.(id, sp.versionId))
                            ).then(() => {
                              const u = api.current?.getSlotVersions?.();
                              if (u) setVersions(u);
                              setStatusMsg(`Mounted ${sp.title}`);
                            })
                          }
                          className="px-1.5 py-0.5 rounded border border-white/15 bg-white/10 text-white hover:bg-white hover:text-black"
                        >
                          Equip
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {loading && (
            <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-accent-secondary transition-all duration-150" style={{ width: `${progressPct}%` }} />
            </div>
          )}

          {statusMsg && <p className="text-[10px] font-mono text-cyan-300 px-0.5 truncate">{statusMsg}</p>}
          {errorMsg && <p className="text-[10px] font-mono text-red-400 px-0.5">{errorMsg}</p>}
        </div>
      )}
    </motion.div>
  );
};

export default CarSlotsPanel;
