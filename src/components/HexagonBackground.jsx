import { useEffect, useRef } from 'react';

/* ─────────────────────────────────────────────────────────────
   HexagonBackground
   Draws a tiling football-style hexagon grid on a <canvas>.
   Each cell pulses independently with a slow glow cycle, and
   two "waves" ripple across the grid diagonally to give life.
   ───────────────────────────────────────────────────────────── */
export default function HexagonBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // ── Config ──────────────────────────────────────────────
    const HEX_RADIUS  = 36;      // flat-to-flat half-width
    const LINE_W      = 1.2;
    const BASE_COLOR  = 'rgba(108, 99, 255, 0.06)';
    const GLOW_COLOR  = 'rgba(108, 99, 255, ';   // appended with alpha + ')'
    const ACCENT_COLOR = 'rgba(0, 212, 255, ';
    const WAVE_SPEED  = 0.0004;  // radians per ms

    let raf;
    let cols, rows, hexW, hexH, offsetX, offsetY;

    // ── Geometry helpers ────────────────────────────────────
    // Flat-top hexagon vertices
    function hexPoints(cx, cy, r) {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i); // flat-top: 0°, 60°, 120° …
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      return pts;
    }

    function drawHex(cx, cy, r, fillAlpha, strokeAlpha, accent = false) {
      const pts = hexPoints(cx, cy, r - 1);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();

      if (fillAlpha > 0) {
        ctx.fillStyle = accent
          ? `${ACCENT_COLOR}${fillAlpha})`
          : `rgba(108, 99, 255, ${fillAlpha})`;
        ctx.fill();
      }

      ctx.strokeStyle = accent
        ? `${ACCENT_COLOR}${strokeAlpha})`
        : `${GLOW_COLOR}${strokeAlpha})`;
      ctx.lineWidth = LINE_W;
      ctx.stroke();
    }

    // ── Grid layout (flat-top hexagon tiling) ───────────────
    function buildGrid(W, H) {
      hexW = HEX_RADIUS * 2;
      hexH = Math.sqrt(3) * HEX_RADIUS;
      cols = Math.ceil(W / (hexW * 0.75)) + 2;
      rows = Math.ceil(H / hexH) + 2;
      offsetX = -HEX_RADIUS;
      offsetY = -hexH / 2;
    }

    function cellCenter(col, row) {
      const x = offsetX + col * (hexW * 0.75);
      const y = offsetY + row * hexH + (col % 2 === 1 ? hexH / 2 : 0);
      return [x, y];
    }

    // ── Resize ──────────────────────────────────────────────
    function resize() {
      canvas.width  = canvas.offsetWidth;
      canvas.height = canvas.offsetHeight;
      buildGrid(canvas.width, canvas.height);
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // ── Mouse tracking ──────────────────────────────────────
    let mouseX = -1000;
    let mouseY = -1000;

    function handleMouseMove(e) {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;
    }
    
    function handleMouseLeave() {
      mouseX = -1000;
      mouseY = -1000;
    }

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseleave', handleMouseLeave);

    // ── Animation loop ──────────────────────────────────────
    let startTime = null;

    function frame(ts) {
      if (!startTime) startTime = ts;
      const t = ts - startTime;
      const W = canvas.width;
      const H = canvas.height;

      ctx.clearRect(0, 0, W, H);

      for (let col = 0; col < cols; col++) {
        for (let row = 0; row < rows; row++) {
          const [cx, cy] = cellCenter(col, row);
          if (cx < -hexW || cx > W + hexW || cy < -hexH || cy > H + hexH) continue;

          // Normalised position for wave calculation
          const nx = cx / W;
          const ny = cy / H;

          // Wave 1: diagonal pulse (purple)
          const wave1 = Math.sin((nx + ny) * 6 - t * WAVE_SPEED * 2) * 0.5 + 0.5;
          // Wave 2: counter-diagonal (cyan accent), slower
          const wave2 = Math.sin((nx - ny) * 5 + t * WAVE_SPEED * 1.3 + 2) * 0.5 + 0.5;
          // Idle flicker per cell
          const flicker = Math.sin(t * 0.0008 + col * 1.7 + row * 2.3) * 0.5 + 0.5;

          const combined   = wave1 * 0.6 + flicker * 0.4;
          const isAccent   = wave2 > 0.82 && wave1 < 0.4;

          let fillAlpha   = isAccent ? wave2 * 0.12 : combined * 0.05;
          let strokeAlpha = isAccent ? 0.35 + wave2 * 0.25 : 0.08 + combined * 0.18;

          // ── Mouse hover glow ──
          const dxMouse = cx - mouseX;
          const dyMouse = cy - mouseY;
          const distMouse = Math.sqrt(dxMouse * dxMouse + dyMouse * dyMouse);
          const hoverRadius = 200;
          
          if (distMouse < hoverRadius) {
            const hoverIntensity = Math.pow(1 - distMouse / hoverRadius, 1.5);
            fillAlpha += hoverIntensity * 0.2;
            strokeAlpha += hoverIntensity * 0.6;
          }

          // ── Edge fade ──
          const dxCenter = cx - W / 2;
          const dyCenter = cy - H / 2;
          const distCenter = Math.sqrt(dxCenter * dxCenter + dyCenter * dyCenter);
          const maxDist = Math.max(W, H) / 1.5;
          // Smooth falloff to 0 at edges
          const edgeFade = Math.pow(Math.max(0, 1 - (distCenter / maxDist)), 1.2);

          fillAlpha *= edgeFade;
          strokeAlpha *= edgeFade;

          drawHex(cx, cy, HEX_RADIUS, fillAlpha, strokeAlpha, isAccent);
        }
      }

      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 0 }}
    />
  );
}
