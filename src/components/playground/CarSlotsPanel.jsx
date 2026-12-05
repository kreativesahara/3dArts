import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BUILD_PRESETS,
  CAR_SLOTS,
  CUSTOMIZABLE_SLOTS,
} from '../../three/playground/carSlots';
import { isModelCached } from '../../three/playground/modelCache';
import {
  DEFAULT_FITMENT,
  FULL_CAR_SLOT_ID,
  deleteStoredPart,
  listStoredParts,
  parseCarSignLines,
  parseUploadedPart,
  saveStoredPart,
} from '../../three/playground/partStorage';

const formatBytes = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const UPLOADABLE_SLOTS = [
  { id: FULL_CAR_SLOT_ID, label: 'Full Car (.GLB / .GLTF)' },
  ...Object.values(CAR_SLOTS).map((s) => ({ id: s.id, label: s.label })),
];

const BUILTIN_STORAGE_CATALOG = [
  { slotId: 'headlamp_L', equipSlots: ['headlamp_L', 'headlamp_R'], versionId: 'gt_yellow', title: 'GT Yellow DRL Headlamps' },
  { slotId: 'taillamp_L', equipSlots: ['taillamp_L', 'taillamp_R'], versionId: 'smoked_exclusive', title: 'Smoked Exclusive Taillamps' },
  { slotId: 'wing', equipSlots: ['wing'], versionId: 'track_high', title: 'Track High-Mount Wing' },
  { slotId: 'front_bumper', equipSlots: ['front_bumper'], versionId: 'carbon_aero', title: 'Carbon Aero Bumper' },
  { slotId: 'bonnet', equipSlots: ['bonnet'], versionId: 'painted', title: 'Body-Color Hood' },
  { slotId: 'wheel_FL', equipSlots: ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'], versionId: 'satin_gold', title: 'Satin Aurum Wheels' },
  { slotId: 'caliper_FL', equipSlots: ['caliper_FL', 'caliper_FR', 'caliper_RL', 'caliper_RR'], versionId: 'pccb_yellow', title: 'PCCB Yellow Calipers' },
];

const LAMP_CHANNELS = {
  headlamp: [
    { id: 'none', label: 'Unmapped' },
    { id: 'indicator', label: 'Indicator' },
    { id: 'drl', label: 'DRL' },
    { id: 'headlamp', label: 'Main Beam' },
  ],
  taillamp: [
    { id: 'none', label: 'Unmapped' },
    { id: 'rearIndicator', label: 'Indicator' },
    { id: 'tail', label: 'Tail / Running' },
    { id: 'brake', label: 'Brake Light' },
    { id: 'reverse', label: 'Reverse Light' },
  ],
};

function oppositeSlot(slotId) {
  if (slotId.endsWith('_L')) return `${slotId.slice(0, -2)}_R`;
  if (slotId.endsWith('_R')) return `${slotId.slice(0, -2)}_L`;
  if (slotId.endsWith('_FL')) return `${slotId.slice(0, -3)}_FR`;
  if (slotId.endsWith('_FR')) return `${slotId.slice(0, -3)}_FL`;
  if (slotId.endsWith('_RL')) return `${slotId.slice(0, -3)}_RR`;
  if (slotId.endsWith('_RR')) return `${slotId.slice(0, -3)}_RL`;
  return null;
}

const CarSlotsPanel = ({ api, isLoaded, externalSlotPick = null, restoredBuild = null, onBuildApply }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('slots'); // 'slots' | 'storage'
  const [activeGroupId, setActiveGroupId] = useState(CUSTOMIZABLE_SLOTS[0].id);
  const [versions, setVersions] = useState({});
  const [mountedCarId, setMountedCarId] = useState(null);
  const [loading, setLoading] = useState(null); // { label, loaded, total }
  const [storedParts, setStoredParts] = useState([]);
  const [uploadSlotId, setUploadSlotId] = useState(FULL_CAR_SLOT_ID);
  const [autoFit, setAutoFit] = useState(true);
  const [autoFrame, setAutoFrame] = useState(true);
  const [editingUploadId, setEditingUploadId] = useState(null);
  const [comparingStock, setComparingStock] = useState(false);
  const compareSnapshotRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isLoaded) return;
    const v = api.current?.getSlotVersions?.();
    if (v) setVersions(v);
    const bs = api.current?.getBuildState?.();
    if (bs) setMountedCarId(bs.carId || null);
    listStoredParts().then(setStoredParts);
  }, [api, isLoaded]);

  useEffect(() => {
    if (!restoredBuild) return;
    if (restoredBuild.slots) setVersions(restoredBuild.slots);
    setMountedCarId(restoredBuild.carId || null);
  }, [restoredBuild]);

  // Respond to clicking a car part directly in the 3D viewport.
  useEffect(() => {
    if (!externalSlotPick?.slotId) return;
    const grp = CUSTOMIZABLE_SLOTS.find((g) => g.slots.includes(externalSlotPick.slotId));
    if (grp) {
      setOpen(true);
      setTab('slots');
      setActiveGroupId(grp.id);
      setStatusMsg(`Selected ${CAR_SLOTS[externalSlotPick.slotId]?.label || grp.label}`);
    }
  }, [externalSlotPick]);

  if (!isLoaded) return null;

  const group = CUSTOMIZABLE_SLOTS.find((g) => g.id === activeGroupId) || CUSTOMIZABLE_SLOTS[0];
  const primarySlot = CAR_SLOTS[group.slots[0]];
  if (!primarySlot) return null;

  const currentVersionId = versions[primarySlot.id] || primarySlot.defaultVersion;

  const selectGroup = (g) => {
    setActiveGroupId(g.id);
    setErrorMsg('');
    if (autoFrame) api.current?.focusSlot?.(g.slots[0]);
  };

  const pickVersion = async (versionId) => {
    if (loading) return;
    setComparingStock(false);
    compareSnapshotRef.current = null;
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
      onBuildApply?.(api.current?.getBuildState?.());
    } catch {
      setErrorMsg('Failed to load part file.');
    } finally {
      setLoading(null);
    }
  };

  const applyPreset = async (preset) => {
    if (loading) return;
    setComparingStock(false);
    compareSnapshotRef.current = null;
    setErrorMsg('');
    setLoading({ label: `preset:${preset.id}`, loaded: 40, total: 100 });
    try {
      const target = {
        paintHex: preset.paintHex ?? api.current?.getCarColor?.(),
        finish: preset.finish,
        wrapStyle: preset.wrapStyle || api.current?.getWrapStyle?.() || 'stripes',
        platformMode: api.current?.getPlatformMode?.() || 'off',
        plateText: api.current?.getPlateText?.() || 'GT4 RS',
        carId: preset.id === 'stock' ? null : mountedCarId,
        slots: preset.slots,
      };
      await api.current?.applyBuildState?.(target, { persist: true });
      const updated = api.current?.getSlotVersions?.();
      if (updated) setVersions(updated);
      onBuildApply?.(api.current?.getBuildState?.());
      setStatusMsg(`Applied ${preset.label} preset`);
    } catch {
      setErrorMsg('Failed to apply build preset.');
    } finally {
      setLoading(null);
    }
  };

  const toggleBeforeAfter = async () => {
    if (loading) return;
    setErrorMsg('');
    setLoading({ label: 'compare', loaded: 50, total: 100 });
    try {
      if (!comparingStock) {
        const cur = api.current?.getBuildState?.();
        compareSnapshotRef.current = cur;
        await api.current?.applyBuildState?.({ slots: {} }, { persist: false });
        setComparingStock(true);
        setStatusMsg('Showing Factory Stock (Before)');
      } else {
        const prev = compareSnapshotRef.current;
        if (prev) await api.current?.applyBuildState?.(prev, { persist: true });
        setComparingStock(false);
        setStatusMsg('Restored Custom Build (After)');
      }
      const updated = api.current?.getSlotVersions?.();
      if (updated) setVersions(updated);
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
      const parsed = await parseUploadedPart(buffer, {
        slotId: uploadSlotId,
        autoFit,
        fitment: DEFAULT_FITMENT,
        fileName: file.name,
      });
      const record = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: file.name.replace(/\.(glb|gltf)$/i, ''),
        fileName: file.name,
        slotId: uploadSlotId,
        bytes: buffer.byteLength,
        size: parsed.size,
        meshCount: parsed.meshCount,
        meshItems: parsed.meshItems,
        autoFit,
        fitment: { ...DEFAULT_FITMENT },
        lampMap: {},
        createdAt: Date.now(),
        buffer,
      };
      await saveStoredPart(record);
      setStoredParts((prev) => [record, ...prev]);
      await api.current?.refreshStorageRack?.();
      if (record.slotId === FULL_CAR_SLOT_ID) {
        await api.current?.mountUploadedCar?.(record);
        const bs = api.current?.getBuildState?.();
        setMountedCarId(bs?.carId || record.id);
        if (bs?.slots) setVersions(bs.slots);
        onBuildApply?.(bs);
        const signTitle = parseCarSignLines(record.name).displayName;
        setStatusMsg(`Mounted "${signTitle}" & updated garage wall sign`);
      } else {
        setEditingUploadId(record.id);
        await api.current?.previewStoragePart?.({
          slotId: record.slotId,
          buffer: record.buffer,
          autoFit: record.autoFit,
          fitment: record.fitment,
          lampMap: record.lampMap,
          fileName: record.fileName,
          focus: true,
        });
        setStatusMsg(`Stored "${record.name}" on rack (${formatBytes(record.bytes)})`);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Could not parse uploaded 3D part.');
    } finally {
      setLoading(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateUploadedRecord = async (item, patch) => {
    const next = { ...item, ...patch };
    setStoredParts((prev) => prev.map((p) => (p.id === item.id ? next : p)));
    await saveStoredPart(next);
    await api.current?.refreshStorageRack?.();
    if (versions[next.slotId] === `custom:${next.id}`) {
      await api.current?.mountUploadedPart?.(next);
    } else {
      await api.current?.previewStoragePart?.({
        slotId: next.slotId,
        buffer: next.buffer,
        autoFit: next.autoFit,
        fitment: next.fitment,
        lampMap: next.lampMap,
        fileName: next.fileName,
        focus: false,
      });
    }
  };

  const handleMountCustom = async (item, targetSlotOverride = null) => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: `mount:${item.id}`, loaded: item.bytes, total: item.bytes });
    try {
      const mountObj = targetSlotOverride ? { ...item, slotId: targetSlotOverride } : item;
      const ok =
        mountObj.slotId === FULL_CAR_SLOT_ID
          ? await api.current?.mountUploadedCar?.(mountObj)
          : await api.current?.mountUploadedPart?.(mountObj);
      if (ok) {
        const bs = api.current?.getBuildState?.();
        if (bs?.slots) setVersions(bs.slots);
        setMountedCarId(bs?.carId || null);
        onBuildApply?.(bs);
        if (mountObj.slotId === FULL_CAR_SLOT_ID) {
          setStatusMsg(`Mounted "${parseCarSignLines(item.name).displayName}"`);
        } else {
          setStatusMsg(`Mounted "${item.name}" to ${CAR_SLOTS[mountObj.slotId]?.label || mountObj.slotId}`);
        }
      } else {
        setErrorMsg('Unable to mount uploaded part onto slot.');
      }
    } catch {
      setErrorMsg('Failed to mount uploaded part.');
    } finally {
      setLoading(null);
    }
  };

  const handleRestoreStockCar = async () => {
    if (loading) return;
    setErrorMsg('');
    setStatusMsg('');
    setLoading({ label: 'restore:stock', loaded: 50, total: 100 });
    try {
      const ok = await api.current?.restoreStockCar?.();
      if (ok) {
        const bs = api.current?.getBuildState?.();
        if (bs?.slots) setVersions(bs.slots);
        setMountedCarId(null);
        onBuildApply?.(bs);
        setStatusMsg('Restored Porsche 911 GT4');
      }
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
      fitment: item.fitment,
      lampMap: item.lampMap,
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
    if (mountedCarId === id) {
      await api.current?.restoreStockCar?.();
      setMountedCarId(null);
      onBuildApply?.(api.current?.getBuildState?.());
    }
    await deleteStoredPart(id);
    setStoredParts((prev) => prev.filter((p) => p.id !== id));
    if (editingUploadId === id) setEditingUploadId(null);
    await api.current?.refreshStorageRack?.();
    setStatusMsg('Removed item from garage storage.');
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
              {/* Presets + Before/After Compare */}
              <div className="flex flex-col gap-1.5 pb-1.5 border-b border-white/10">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] text-white/40 uppercase">Presets</span>
                  <button
                    type="button"
                    disabled={!!loading}
                    onClick={toggleBeforeAfter}
                    className={`px-2 py-0.5 rounded font-mono text-[9px] border transition
                      ${comparingStock
                        ? 'bg-amber-400/20 border-amber-300/60 text-amber-200'
                        : 'border-white/15 text-white/70 hover:text-white'}`}
                  >
                    {comparingStock ? 'Show Custom' : 'Before / After'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {BUILD_PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      disabled={!!loading}
                      onClick={() => applyPreset(pr)}
                      className="px-2 py-1 rounded-lg border border-white/10 bg-white/[0.04] text-[10px] text-white/80 hover:bg-white/15 hover:text-white truncate transition"
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between px-0.5">
                <span className="font-mono text-[9px] text-white/40 uppercase">Car Slots</span>
                <label className="flex items-center gap-1 font-mono text-[9px] text-white/55 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoFrame}
                    onChange={(e) => {
                      setAutoFrame(e.target.checked);
                      api.current?.setAutoFrame?.(e.target.checked);
                    }}
                    className="accent-cyan-400"
                  />
                  Auto-frame
                </label>
              </div>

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
                      onClick={() => selectGroup(g)}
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
                    Target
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

                {uploadSlotId !== FULL_CAR_SLOT_ID && (
                  <label className="flex items-center gap-1.5 text-[10px] text-white/65 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoFit}
                      onChange={(e) => setAutoFit(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    Auto-fit uploaded size to slot
                  </label>
                )}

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
                  {uploadSlotId === FULL_CAR_SLOT_ID ? '+ Upload Car (.GLB / .GLTF)' : '+ Upload Part (.GLB / .GLTF)'}
                </button>
              </div>

              {mountedCarId && (
                <button
                  type="button"
                  disabled={!!loading}
                  onClick={handleRestoreStockCar}
                  className="w-full py-1.5 px-2.5 rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 font-mono text-[10px] transition"
                >
                  Restore Stock Porsche 911
                </button>
              )}

              {/* Uploaded custom cars & parts + Fitment & Lamp Mapping */}
              {storedParts.length > 0 && (
                <div className="flex flex-col gap-1 max-h-56 overflow-y-auto pr-0.5">
                  <span className="font-mono text-[9px] text-white/40 uppercase tracking-wider px-0.5">
                    Uploaded Storage ({storedParts.length})
                  </span>
                  {storedParts.map((item) => {
                    const isFullCar = item.slotId === FULL_CAR_SLOT_ID;
                    const mounted = isFullCar ? mountedCarId === item.id : versions[item.slotId] === `custom:${item.id}`;
                    const editing = !isFullCar && editingUploadId === item.id;
                    const fit = item.fitment || DEFAULT_FITMENT;
                    const opp = isFullCar ? null : oppositeSlot(item.slotId);
                    const isLightSlot = !isFullCar && (item.slotId.startsWith('headlamp_') || item.slotId.startsWith('taillamp_'));
                    const lampChoices = item.slotId.startsWith('taillamp_') ? LAMP_CHANNELS.taillamp : LAMP_CHANNELS.headlamp;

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
                          <span className="truncate">{isFullCar ? 'Full Car' : CAR_SLOTS[item.slotId]?.label || item.slotId}</span>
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
                            {!isFullCar && (
                              <button
                                type="button"
                                onClick={() => setEditingUploadId(editing ? null : item.id)}
                                className={`px-1.5 py-0.5 rounded border ${editing ? 'border-cyan-400 text-cyan-200' : 'border-white/15 text-white/70'}`}
                              >
                                Fit
                              </button>
                            )}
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

                        {editing && (
                          <div className="pt-1.5 border-t border-white/10 flex flex-col gap-1.5 font-mono text-[9px] text-white/60">
                            {[
                              { label: 'Offset X', idx: 0, min: -0.5, max: 0.5, step: 0.02 },
                              { label: 'Offset Y', idx: 1, min: -0.5, max: 0.5, step: 0.02 },
                              { label: 'Offset Z', idx: 2, min: -0.5, max: 0.5, step: 0.02 },
                            ].map(({ label, idx, min, max, step }) => (
                              <label key={label} className="flex items-center justify-between gap-2">
                                <span className="w-14">{label}</span>
                                <input
                                  type="range"
                                  min={min}
                                  max={max}
                                  step={step}
                                  value={fit.offset[idx]}
                                  onChange={(e) => {
                                    const nextOff = [...fit.offset];
                                    nextOff[idx] = parseFloat(e.target.value);
                                    updateUploadedRecord(item, { fitment: { ...fit, offset: nextOff } });
                                  }}
                                  className="flex-1 accent-cyan-400"
                                />
                                <span className="w-9 text-right">{fit.offset[idx].toFixed(2)}</span>
                              </label>
                            ))}

                            <label className="flex items-center justify-between gap-2">
                              <span className="w-14">Yaw °</span>
                              <input
                                type="range"
                                min={-180}
                                max={180}
                                step={5}
                                value={fit.rotation[1]}
                                onChange={(e) => {
                                  const nextRot = [...fit.rotation];
                                  nextRot[1] = parseFloat(e.target.value);
                                  updateUploadedRecord(item, { fitment: { ...fit, rotation: nextRot } });
                                }}
                                className="flex-1 accent-cyan-400"
                              />
                              <span className="w-9 text-right">{fit.rotation[1]}°</span>
                            </label>

                            <label className="flex items-center justify-between gap-2">
                              <span className="w-14">Scale</span>
                              <input
                                type="range"
                                min={0.5}
                                max={1.8}
                                step={0.05}
                                value={fit.scale}
                                onChange={(e) => updateUploadedRecord(item, { fitment: { ...fit, scale: parseFloat(e.target.value) } })}
                                className="flex-1 accent-cyan-400"
                              />
                              <span className="w-9 text-right">{fit.scale.toFixed(2)}×</span>
                            </label>

                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => updateUploadedRecord(item, { fitment: { ...fit, mirrorX: !fit.mirrorX } })}
                                className={`flex-1 py-1 rounded border ${fit.mirrorX ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200' : 'border-white/15'}`}
                              >
                                Mirror X
                              </button>
                              {opp && (
                                <button
                                  type="button"
                                  onClick={() => handleMountCustom(item, opp)}
                                  className="flex-1 py-1 rounded border border-white/15 hover:bg-white/10 text-white"
                                >
                                  Also → {opp.split('_').pop()}
                                </button>
                              )}
                            </div>

                            {isLightSlot && item.meshItems?.length > 0 && (
                              <div className="pt-1 border-t border-white/10 flex flex-col gap-1">
                                <span className="text-white/45 uppercase">Lamp Wiring Map</span>
                                {item.meshItems.slice(0, 6).map((mi, idx) => (
                                  <div key={`${mi.meshName}-${idx}`} className="flex items-center justify-between gap-1">
                                    <span className="truncate flex-1 text-white/75" title={mi.meshName}>
                                      {mi.meshName}
                                    </span>
                                    <select
                                      value={item.lampMap?.[mi.meshName] || 'none'}
                                      onChange={(e) => {
                                        const nextMap = { ...(item.lampMap || {}), [mi.meshName]: e.target.value };
                                        updateUploadedRecord(item, { lampMap: nextMap });
                                      }}
                                      className="bg-black/80 border border-white/15 rounded px-1 py-0.5 text-[10px] text-white"
                                    >
                                      {lampChoices.map((lc) => (
                                        <option key={lc.id} value={lc.id}>
                                          {lc.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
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
