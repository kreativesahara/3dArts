import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CAR_SLOTS, CUSTOMIZABLE_SLOTS } from '../../three/playground/carSlots';
import { isModelCached } from '../../three/playground/modelCache';

const formatBytes = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const CarSlotsPanel = ({ api, isLoaded }) => {
  const [open, setOpen] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState(CUSTOMIZABLE_SLOTS[0].id);
  const [versions, setVersions] = useState({});
  const [loading, setLoading] = useState(null); // { groupId, versionId, loaded, total }
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isLoaded) return;
    const v = api.current?.getSlotVersions?.();
    if (v) setVersions(v);
  }, [api, isLoaded]);

  if (!isLoaded) return null;

  const group = CUSTOMIZABLE_SLOTS.find((g) => g.id === activeGroupId) || CUSTOMIZABLE_SLOTS[0];
  const primarySlot = CAR_SLOTS[group.slots[0]];
  if (!primarySlot) return null;

  const currentVersionId = versions[primarySlot.id] || primarySlot.defaultVersion;
  const totalBytes = primarySlot.versions.reduce((sum, v) => sum + (v.id === 'stock' ? 0 : v.bytes), 0);
  void totalBytes;

  const pickVersion = async (versionId) => {
    if (loading) return;
    setErrorMsg('');
    const targetSlots = group.slots;
    const partTotals = targetSlots.map((id) => CAR_SLOTS[id]?.versions.find((v) => v.id === versionId)?.bytes || 0);
    const knownTotal = partTotals.reduce((a, b) => a + b, 0);

    setLoading({ groupId: group.id, versionId, loaded: 0, total: knownTotal });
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
          Slots · <span className="text-white/75">{CUSTOMIZABLE_SLOTS.length} Swappable</span>
        </span>
        <span className="font-mono text-[10px] text-white/60">{open ? '−' : '+'}</span>
      </button>

      {open && (
        <div className="mt-2.5 flex flex-col gap-2.5">
          {/* Slot selector pills */}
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

          {/* Slot mount + size readout */}
          <div className="px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 font-mono text-[9px] text-white/45 flex flex-col gap-0.5">
            <div className="flex justify-between">
              <span>MOUNT</span>
              <span className="text-white/70">
                [{primarySlot.mount.map((n) => n.toFixed(2)).join(', ')}] m
              </span>
            </div>
            <div className="flex justify-between">
              <span>SIZE</span>
              <span className="text-white/70">
                {primarySlot.size.map((n) => n.toFixed(2)).join(' × ')} m
              </span>
            </div>
          </div>

          {/* Versions for the selected slot */}
          <div className="flex flex-col gap-1">
            {primarySlot.versions.map((ver) => {
              const isCurrent = currentVersionId === ver.id;
              const isBusy = loading?.groupId === group.id && loading?.versionId === ver.id;
              const cached = !ver.url || isModelCached(ver.url);
              const multiCount = group.slots.length;
              const sizeBytes = multiCount > 1
                ? group.slots.reduce((s, id) => s + (CAR_SLOTS[id]?.versions.find((v) => v.id === ver.id)?.bytes || 0), 0)
                : ver.bytes;

              return (
                <button
                  key={ver.id}
                  type="button"
                  disabled={!!loading}
                  onClick={() => pickVersion(ver.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs transition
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
              );
            })}
          </div>

          {loading && (
            <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div
                className="h-full bg-accent-secondary transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}

          {errorMsg && <p className="text-[10px] font-mono text-red-400 px-1">{errorMsg}</p>}
        </div>
      )}
    </motion.div>
  );
};

export default CarSlotsPanel;
