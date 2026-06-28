import React, { useRef, useEffect } from 'react';

const MatrixBackground = () => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    
    // Set canvas dimensions to window
    let width = window.innerWidth;
    let height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;

    // Characters string (Katakana + Latin + Numerals)
    const chars = 'アァカサタナハマヤャラワガザダバパイィキシチニヒミリヰギジヂビピウゥクスツヌフムユュルグズブヅプエェケセテネヘメレゲゼデベペオォコソトノホモヨョロゴゾドボポヴッン0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const charArray = chars.split('');

    const fontSize = 16;
    let columns = Math.floor(width / fontSize);

    // Array to hold the Y coordinate for each column
    let drops = [];
    for (let i = 0; i < columns; i++) {
      drops[i] = Math.random() * -100; // start off-screen randomly
    }

    // Colors mapping to Neon Cyber Theme
    const PURPLE = '#6c63ff';
    const CYAN = '#00d4ff';

    // Mouse tracking
    let mouseX = -1000;
    let mouseY = -1000;

    const onMouseMove = (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };
    
    const onMouseLeave = () => {
      mouseX = -1000;
      mouseY = -1000;
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseleave', onMouseLeave);

    const onResize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
      
      const newColumns = Math.floor(width / fontSize);
      if (newColumns > columns) {
        for (let i = columns; i < newColumns; i++) {
          drops[i] = Math.random() * -100;
        }
      }
      columns = newColumns;
    };
    window.addEventListener('resize', onResize);

    const draw = () => {
      // Translucent black background creates the trailing effect
      ctx.fillStyle = 'rgba(10, 10, 15, 0.08)'; // matches bg-primary
      ctx.fillRect(0, 0, width, height);

      ctx.font = `${fontSize}px monospace`;
      ctx.textAlign = 'center';

      for (let i = 0; i < drops.length; i++) {
        // Pick a random character
        const text = charArray[Math.floor(Math.random() * charArray.length)];

        // Calculate position
        const x = i * fontSize + (fontSize / 2);
        const y = drops[i] * fontSize;

        // Interaction logic: calculate distance from mouse
        const dx = mouseX - x;
        const dy = mouseY - y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Push characters away slightly if near mouse (Scatter effect)
        let renderX = x;
        let renderY = y;
        let isGlow = false;

        if (distance < 150) {
          const force = (150 - distance) / 150;
          renderX += (dx / distance) * -force * 20; // push horizontally
          isGlow = true;
        }

        // Color setup
        // Top of the drop is white/bright, tail is colored
        // We'll alternate columns between cyan and purple theme
        const isCyanCol = i % 2 === 0;
        const baseColor = isCyanCol ? CYAN : PURPLE;

        if (isGlow) {
          // If near mouse, blast it bright white with shadow
          ctx.fillStyle = '#ffffff';
          ctx.shadowBlur = 15;
          ctx.shadowColor = baseColor;
        } else if (Math.random() > 0.95) {
          // Occasional random bright flash
          ctx.fillStyle = '#ffffff';
          ctx.shadowBlur = 10;
          ctx.shadowColor = '#ffffff';
        } else {
          // Normal falling text
          ctx.fillStyle = baseColor;
          ctx.shadowBlur = 0;
        }

        // Draw the character
        ctx.fillText(text, renderX, renderY);

        // Reset drop to top randomly when it hits bottom
        if (y > height && Math.random() > 0.975) {
          drops[i] = 0;
        }

        // Speed adjustment
        drops[i] += 1; // move down 1 line
      }
    };

    let intervalId = setInterval(draw, 33); // ~30fps

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseleave', onMouseLeave);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute top-0 left-0 w-full h-full z-0 pointer-events-none"
      style={{
        maskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
      }}
    />
  );
};

export default MatrixBackground;
