import { useRef, useEffect } from 'react';
import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   VERTEX SHADER — grid terrain displacement driven by a mouse
   point. Sends vElevation to the fragment shader for coloring.
   ───────────────────────────────────────────────────────────── */
const vertexShader = `
  uniform float uTime;
  uniform vec2  uMouse;      // -1..1 normalised screen coords
  uniform float uMouseStrength;
  uniform float uFlipY;      // 1.0 for floor, -1.0 for ceiling

  varying float vElevation;
  varying vec2  vUv;

  // Classic 2-D noise helper
  vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }
  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0,0.0) : vec2(0.0,1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod(i, 289.0);
    vec3 p = permute(permute(i.y + vec3(0.0,i1.y,1.0)) + i.x + vec3(0.0,i1.x,1.0));
    vec3 m = max(0.5 - vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)), 0.0);
    m = m*m; m = m*m;
    vec3 x = 2.0*fract(p*C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x+0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314*(a0*a0+h*h);
    vec3 g;
    g.x  = a0.x *x0.x  + h.x *x0.y;
    g.yz = a0.yz*x12.xz + h.yz*x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    vUv = uv;
    vec4 modelPos = modelMatrix * vec4(position, 1.0);

    // Layered noise waves — base drift
    float n1 = snoise(vec2(modelPos.x * 0.08 + uTime * 0.15, modelPos.z * 0.08 - uTime * 0.10)) * 1.8;
    float n2 = snoise(vec2(modelPos.x * 0.20 - uTime * 0.20, modelPos.z * 0.20 + uTime * 0.12)) * 0.8;

    // Mouse repulsion ripple — a radial wave that emanates from the pointer
    vec2 mouseWorld = uMouse * vec2(28.0, 20.0); // map ndc to world extents
    float dist = distance(modelPos.xz, mouseWorld);
    float ripple = uMouseStrength * sin(dist * 0.5 - uTime * 3.0) * exp(-dist * 0.08) * 3.5;

    float elevation = n1 + n2 + ripple;
    modelPos.y += elevation * uFlipY;

    vElevation = elevation;

    gl_Position = projectionMatrix * viewMatrix * modelPos;
  }
`;

/* ─────────────────────────────────────────────────────────────
   FRAGMENT SHADER — colors the grid by elevation with purple→cyan
   ───────────────────────────────────────────────────────────── */
const fragmentShader = `
  varying float vElevation;
  varying vec2  vUv;

  void main() {
    // Remap elevation to 0..1
    float t = clamp((vElevation + 3.0) / 6.0, 0.0, 1.0);

    // Purple to Cyan to white at peaks
    vec3 col1 = vec3(0.424, 0.388, 1.0);   // #6c63ff
    vec3 col2 = vec3(0.0,   0.831, 1.0);   // #00d4ff
    vec3 col3 = vec3(0.659, 0.333, 0.969); // #a855f7

    vec3 color = mix(col1, col2, t);
    color = mix(color, col3, clamp(t - 0.6, 0.0, 1.0) * 2.5);

    // Fade out at grid edges
    float edgeFade = 1.0 - smoothstep(0.3, 0.5, abs(vUv.x - 0.5) * 2.0);
    edgeFade     *= 1.0 - smoothstep(0.3, 0.5, abs(vUv.y - 0.5) * 2.0);

    gl_FragColor = vec4(color, (0.28 + t * 0.45) * edgeFade);
  }
`;

/* ─────────────────────────────────────────────────────────────
   COMPONENT
   ───────────────────────────────────────────────────────────── */
const InteractiveBackground = () => {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    /* ── Renderer ── */
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      return undefined; // purely decorative — skip silently without WebGL
    }
    // A soft background doesn't need retina resolution.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(0x000000, 0);
    mount.appendChild(renderer.domElement);

    /* ── Scene & Camera ── */
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 500);
    camera.position.set(0, 18, 28);
    camera.lookAt(0, 0, 0);

    /* ── Mouse tracking ── */
    const mouse      = new THREE.Vector2(0, 0); // smoothed
    const rawMouse   = new THREE.Vector2(0, 0); // raw -1..1
    let   mouseStrength = 0;                     // lerped 0→1 on move

    const onMouseMove = (e) => {
      rawMouse.x =  (e.clientX / window.innerWidth)  * 2 - 1;
      rawMouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      mouseStrength = 1.0;
    };
    window.addEventListener('mousemove', onMouseMove);

    /* ──────────────────────────────────────────
       LAYER 1 — Displaced grid terrain (Floor and Ceiling)
       ────────────────────────────────────────── */
    const gridGeo = new THREE.PlaneGeometry(60, 44, 90, 66);
    gridGeo.rotateX(-Math.PI / 2);

    const gridUniforms = {
      uTime:          { value: 0 },
      uMouse:         { value: new THREE.Vector2(0, 0) },
      uMouseStrength: { value: 0 },
    };

    const gridMatFloor = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...gridUniforms, uFlipY: { value: 1.0 } },
      transparent: true,
      wireframe: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const gridFloor = new THREE.Mesh(gridGeo, gridMatFloor);
    scene.add(gridFloor);

    const gridMatCeiling = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...gridUniforms, uFlipY: { value: -1.0 } },
      transparent: true,
      wireframe: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const gridCeiling = new THREE.Mesh(gridGeo, gridMatCeiling);
    gridCeiling.position.y = 36; // Place high above camera (cam base is Y=18)
    scene.add(gridCeiling);

    const gridMatFooter = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...gridUniforms, uFlipY: { value: 1.0 } },
      transparent: true,
      wireframe: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const gridFooter = new THREE.Mesh(gridGeo, gridMatFooter);
    gridFooter.position.y = -36; // Place below current floor
    gridFooter.position.z = -72; // Shift deeper in Z to match camera dive
    scene.add(gridFooter);

    /* ──────────────────────────────────────────
       LAYER 2 — Floating wireframe icosahedra
       ────────────────────────────────────────── */
    const floaters = [];
    const floaterColors = [0x6c63ff, 0x00d4ff, 0xa855f7, 0xff6b35];

    for (let i = 0; i < 6; i++) {
      const size    = 0.6 + Math.random() * 1.4;
      const icoGeo  = new THREE.IcosahedronGeometry(size, 0);
      const icoMat  = new THREE.MeshBasicMaterial({
        color: floaterColors[i % floaterColors.length],
        wireframe: true,
        transparent: true,
        opacity: 0.35 + Math.random() * 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ico = new THREE.Mesh(icoGeo, icoMat);

      // Spread them across the scene
      ico.position.set(
        (Math.random() - 0.5) * 40,
        Math.random() * 10 + 2,
        (Math.random() - 0.5) * 25
      );

      const data = {
        mesh:      ico,
        speed:     0.3 + Math.random() * 0.5,
        offset:    Math.random() * Math.PI * 2,
        floatAmp:  1.0 + Math.random() * 2.0,
        baseY:     ico.position.y,
        rotAxis:   new THREE.Vector3(
          Math.random() - 0.5,
          Math.random() - 0.5,
          Math.random() - 0.5
        ).normalize(),
      };

      floaters.push(data);
      scene.add(ico);
    }

    /* ──────────────────────────────────────────
       LAYER 3 — Deep ambient star particles
       ────────────────────────────────────────── */
    const starCount  = 900;
    const starGeo    = new THREE.BufferGeometry();
    const starPos    = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);

    const sC1 = new THREE.Color(0x6c63ff);
    const sC2 = new THREE.Color(0x00d4ff);
    const sC3 = new THREE.Color(0xffffff);

    for (let i = 0; i < starCount; i++) {
      starPos[i*3]   = (Math.random() - 0.5) * 120;
      starPos[i*3+1] = (Math.random() - 0.5) * 60;
      starPos[i*3+2] = (Math.random() - 0.5) * 80 - 10;
      const c = [sC1, sC2, sC3][Math.floor(Math.random() * 3)];
      starColors[i*3]   = c.r;
      starColors[i*3+1] = c.g;
      starColors[i*3+2] = c.b;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

    const starMat = new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    /* ──────────────────────────────────────────
       RESIZE
       ────────────────────────────────────────── */
    const onResize = () => {
      if (!mount) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      if (reducedMotion) renderer.render(scene, camera);
    };
    window.addEventListener('resize', onResize);

    /* ──────────────────────────────────────────
       ANIMATION LOOP
       ────────────────────────────────────────── */
    const clock = new THREE.Clock();
    let raf;

    /* ── Scroll tracking ── */
    let scrollY = window.scrollY;
    const onScroll = () => {
      scrollY = window.scrollY;
    };
    window.addEventListener('scroll', onScroll);

    // Camera base position
    const camBase = new THREE.Vector3(0, 18, 28);
    const camTarget = new THREE.Vector3();

    // Only animate while the hero is on screen and the tab is visible.
    let onScreen = true;
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) start();
    });
    io.observe(mount);
    const onVisibility = () => !document.hidden && start();
    document.addEventListener('visibilitychange', onVisibility);

    const start = () => {
      if (raf == null && !reducedMotion) {
        clock.getDelta(); // don't count the paused time
        raf = requestAnimationFrame(animate);
      }
    };

    const animate = () => {
      if (!onScreen || document.hidden) {
        raf = null;
        return;
      }
      raf = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 1 / 20);
      const t = clock.elapsedTime;
      const k = (lambda) => 1 - Math.exp(-lambda * dt); // frame-rate independent easing

      // Smooth mouse
      mouse.x += (rawMouse.x - mouse.x) * k(3.7);
      mouse.y += (rawMouse.y - mouse.y) * k(3.7);
      mouseStrength += (0 - mouseStrength) * k(2.4); // decay when still

      // Update grid shader uniforms
      gridUniforms.uTime.value          = t;
      gridUniforms.uMouse.value.set(mouse.x, mouse.y);
      gridUniforms.uMouseStrength.value = mouseStrength;

      // Camera parallax — tilts gently toward mouse AND dives based on scroll
      const scrollFactor = scrollY * 0.0015; // Adjusted to be slower
      camTarget.set(
        camBase.x + mouse.x * 3,
        camBase.y - mouse.y * 1.5 - scrollFactor * 4.0, // Camera moves down
        camBase.z - scrollFactor * 8.0                  // Camera flies forward
      );
      camera.position.lerp(camTarget, k(2.4));
      camera.lookAt(0, scrollFactor * 2.0, 0); // Tilt camera slightly up as we go down

      // Stars slow rotation
      stars.rotation.y = t * 0.015;
      stars.rotation.x = mouse.y * 0.04;

      // Animate floating icosahedra
      floaters.forEach(({ mesh, speed, offset, floatAmp, baseY, rotAxis }) => {
        mesh.position.y = baseY + Math.sin(t * speed + offset) * floatAmp;
        // Drift toward mouse subtly
        mesh.position.x += (mouse.x * 2 - mesh.position.x) * k(0.12);
        mesh.rotateOnAxis(rotAxis, 0.3 * dt);
      });

      renderer.render(scene, camera);
    };

    if (reducedMotion) {
      clock.getDelta();
      renderer.render(scene, camera); // single static frame
    } else {
      start();
    }

    /* ── Cleanup ── */
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(raf);
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      gridGeo.dispose();
      gridMatFloor.dispose();
      gridMatCeiling.dispose();
      gridMatFooter.dispose();
      starGeo.dispose();
      starMat.dispose();
      floaters.forEach(({ mesh }) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      });
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="absolute inset-0 w-full h-full z-0 overflow-hidden"
      style={{
        pointerEvents: 'none', 
        transform: 'translateY(-45vh)',
        maskImage: 'linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
      }}
    />
  );
};

export default InteractiveBackground;
