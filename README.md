# Kreativ Saharaa — 3D & Animation Portfolio

[![Vite](https://img.shields.io/badge/Vite-B73BFE?style=for-the-badge&logo=vite&logoColor=FFD62E)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=three.dot-js&logoColor=white)](https://threejs.org/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

A premium, interactive portfolio showcasing high-end **3D Modeling**, **Character Animation (Maya)**, and **WebGL-driven Web Experiences**. This project combines professional 3D artistry with modern web engineering to deliver a "wow" experience for potential clients and partners.

---

## 🚀 WebGL & 3D Scene Architecture

The core of this portfolio's interactivity is powered by **Three.js**, delivering cinematic real-time 3D rendering directly in the browser.

### 1. Interactive Garage Scene (`/playground`)

The flagship feature — a fully realized 3D garage environment with a real **Porsche 911 GLB model**. Built as a modular Three.js pipeline:

| Module | Responsibility |
|---|---|
| `useGarageScene.js` | React hook — wires up scene lifecycle, animation loop, resize handling & cleanup |
| `buildGarage.js` | Procedurally constructs the garage environment (floor, walls, props) |
| `buildLighting.js` | Sets up physically-based lighting rigs |
| `lightingEffects.js` | `pulseAccentLights()` — drives animated neon accent glow on each frame |
| `loadPorscheModel.js` | Async GLB loader for the Porsche 911 hero asset |
| `createCamera.js` | Perspective camera factory with responsive resize logic |

**Scene highlights:**
- `ACESFilmic` tone-mapping & `PCFSoft` shadow maps for cinematic quality
- `FogExp2` atmospheric depth
- `OrbitControls` with damping, polar/pan limits — mouse & touch friendly
- Responsive — pixel-ratio and camera FOV adapt to all screen widths
- Full teardown on unmount (geometry/material disposal, RAF cancellation)

### 2. Framer Motion UI Layer

Bridges static UI with the 3D space:
- **Typewriter Cursor** — character-by-character hero text reveal
- **Laser Typewriter** — stagger-scan animation for the hero subtitle
- **Micro-interactions** — hover states and scroll-triggered card reveals

### 3. High-Fidelity 3D Assets (FT. Maya)

| Asset | Size | Usage |
|---|---|---|
| `porche_911.glb` | ~11 MB | Hero car in the garage scene |
| `porche_gt4.glb` | ~96 MB | Extended showcase asset |

Assets are authored in **Autodesk Maya** and exported to GLB, preserving PBR materials and geometry detail.

---

## 🗂️ Project Structure

```
3DportfolioFTmaya/
├── public/
│   └── models/
│       ├── porche_911.glb          # Porsche 911 — hero scene car
│       └── porche_gt4.glb          # Porsche GT4 — showcase asset
├── src/
│   ├── App.jsx                     # Landing page (hero, services grid)
│   ├── index.css                   # Global design tokens & utilities
│   ├── components/
│   │   ├── navbar/                 # Site navigation
│   │   ├── clock/                  # Live clock widget
│   │   ├── playground/
│   │   │   ├── PlaygroundHeader.jsx    # Garage scene title overlay
│   │   │   └── PlaygroundHUD.jsx       # Controls HUD overlay
│   │   ├── Footer.jsx
│   │   ├── ServiceCard.jsx
│   │   └── TextEffects.jsx         # TypewriterCursor & LaserTypewriter
│   ├── three/
│   │   └── playground/
│   │       ├── useGarageScene.js       # React hook — scene orchestrator
│   │       ├── buildGarage.js          # Environment geometry builder
│   │       ├── buildLighting.js        # PBR lighting setup
│   │       ├── lightingEffects.js      # Animated accent lights
│   │       ├── loadPorscheModel.js     # GLB async loader
│   │       └── createCamera.js         # Camera factory + resize
│   ├── views/
│   │   ├── Playground.jsx          # /playground route — garage experience
│   │   ├── About.jsx               # /about route
│   │   └── Contact.jsx             # /contact route
│   └── assets/
│       └── animateone.gif          # Hero section animated background
└── data/
    └── services.json               # Services grid content
```

---

## 🎨 Design System

The project follows a **Sleek Dark Mode / Glassmorphism** aesthetic:
- **Typography**: Modern, geometric fonts (Inter/Outfit) for a premium feel.
- **Color Palette**: Deep obsidian backgrounds `#0a0a0f` with vibrant neon accents (Accent Primary: `#6c63ff`, Accent Secondary: High-contrast cyan).
- **Glassmorphism**: Backdrop blur effects and semi-transparent surfaces (`bg-surface-glass`) for a sophisticated layered look.
- **3D Ambiance**: Scene fog (`FogExp2`) and pulsing accent lights extend the design system into the WebGL layer.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + Vite 5 |
| 3D Engine | Three.js `^0.167` + OrbitControls |
| Styling | Tailwind CSS 3 (custom design tokens) |
| Animation | Framer Motion 12 |
| Routing | React Router DOM 6 |
| Forms | React Hook Form |
| Deployment | Vercel (`vercel.json` configured) |

---

## 📦 Getting Started

### Prerequisites
- Node.js (v18+)
- npm or yarn

### Installation
1. Clone the repository:
   ```bash
   git clone https://github.com/your-repo/3DportfolioFTmaya.git
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```

### Routes

| Path | Description |
|---|---|
| `/` | Landing page — hero, services grid |
| `/playground` | Interactive 3D garage scene (Porsche 911) |
| `/about` | About & skills |
| `/contact` | Contact form |

---

## 📄 License
This project is for portfolio display purposes. All 3D assets and animations are property of **Kreativ Saharaa**.

---

*"Bring your imagination to life through the power of 3D."*
