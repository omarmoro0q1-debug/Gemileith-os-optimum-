import React, { useState, useEffect, useCallback } from 'react';
import { motion, useMotionValue, useSpring, useTransform, useVelocity, AnimatePresence } from 'motion/react';
import * as LucideIcons from 'lucide-react';
import { AppProfile, VisualMaterial } from '../types';
import { triggerHapticInteraction } from '../utils/feedback';

interface Props {
  app: AppProfile;
  exploded: boolean;
  size?: number;
  batteryLow?: boolean;
}

// --- WebGL Shader Hook ---
function useWebGLSurface(material: VisualMaterial, baseColor: string, enabled: boolean) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!enabled || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl');
    if (!gl) return;

    // Convert hex to RGB relative to 1.0
    const hexToRgb = (hex: string) => {
      const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
      return result ? [
        parseInt(result[1], 16) / 255.0,
        parseInt(result[2], 16) / 255.0,
        parseInt(result[3], 16) / 255.0
      ] : [0.5, 0.5, 0.5];
    };

    const color = hexToRgb(baseColor);
    let intensity = material === 'PolishedGlass' ? 0.3 : material === 'MatteMetal' ? 0.1 : 0.0;
    
    // Very basic procedural noise shader
    const vsSource = `
      attribute vec4 aVertexPosition;
      void main() {
        gl_Position = aVertexPosition;
      }
    `;
    const fsSource = `
      precision mediump float;
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uIntensity;

      // Pseudo-random noise
      float rand(vec2 co){
          return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / 200.0;
        float noise = rand(uv + uTime * 0.001);
        vec3 finalColor = uColor + (vec3(noise) * uIntensity);
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `;

    const initShader = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };

    const vertexShader = initShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = initShader(gl.FRAGMENT_SHADER, fsSource);
    const program = gl.createProgram()!;
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.useProgram(program);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1.0,  1.0,
       1.0,  1.0,
      -1.0, -1.0,
       1.0, -1.0,
    ]), gl.STATIC_DRAW);

    const positionAttributeLocation = gl.getAttribLocation(program, "aVertexPosition");
    gl.enableVertexAttribArray(positionAttributeLocation);
    gl.vertexAttribPointer(positionAttributeLocation, 2, gl.FLOAT, false, 0, 0);

    const uColorLoc = gl.getUniformLocation(program, "uColor");
    const uTimeLoc = gl.getUniformLocation(program, "uTime");
    const uIntensityLoc = gl.getUniformLocation(program, "uIntensity");

    let rAF: number;
    let startTime = performance.now();

    const render = (now: number) => {
      gl.uniform3f(uColorLoc, color[0], color[1], color[2]);
      gl.uniform1f(uTimeLoc, now - startTime);
      gl.uniform1f(uIntensityLoc, intensity);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rAF = requestAnimationFrame(render);
    };
    
    // Only animate if it's a material that benefits from procedural noise
    if (material === 'PolishedGlass' || material === 'MatteMetal') {
      rAF = requestAnimationFrame(render);
    } else {
      gl.clearColor(0,0,0,0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    return () => cancelAnimationFrame(rAF);
  }, [material, baseColor, enabled]);

  return canvasRef;
}

export const GemileithIcon = React.memo(function GemileithIcon({ app, exploded, size = 120, batteryLow = false }: Props) {
  // Fallback to Circle if the iconName doesn't strictly match a Lucide component
  const IconCmp = (LucideIcons as any)[app.iconName] || LucideIcons.Circle;

  // Smooth out gesture values
  const springConfig = { stiffness: 400, damping: 30 };
  const zZoom = useMotionValue(1);
  const zZoomSpring = useSpring(zZoom, springConfig);

  const baseZ = exploded ? 40 : 0;
  const gapZ = useTransform(zZoomSpring, (z) => exploded ? 50 * z : 0);

  // Gesture & Hover motion values
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scaleValue = useMotionValue(1);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const springMouseX = useSpring(mouseX, { stiffness: 200, damping: 15, mass: 0.8 });
  const springMouseY = useSpring(mouseY, { stiffness: 200, damping: 15, mass: 0.8 });
  
  const rotateX = useSpring(useTransform(y, [-100, 100], [exploded ? 90 : 30, exploded ? 30 : -30]), springConfig);
  const rotateZ = useSpring(useTransform(x, [-100, 100], [exploded ? -15 : -30, exploded ? -75 : 30]), springConfig);
  const scale = useSpring(scaleValue, { stiffness: 300, damping: 30 });

  // Gravitational pull: pulling sub-layers towards the center based on mouse distance
  // Higher distance means we inversely pull the parallax layers towards 0 (the center)
  const gravityScale = useTransform([springMouseX, springMouseY], ([mx, my]) => {
     const dist = Math.sqrt((mx as number)**2 + (my as number)**2);
     return 1 - Math.min(dist / 400, 0.4);
  });
  
  // Parallax offsets for layers (with gravity pull scaling them inwards)
  const layer1X = useTransform([springMouseX, gravityScale], ([mx, g]) => (mx as number) * 0.05 * (g as number));
  const layer1Y = useTransform([springMouseY, gravityScale], ([my, g]) => (my as number) * 0.05 * (g as number));
  const layer2X = useTransform([springMouseX, gravityScale], ([mx, g]) => (mx as number) * 0.15 * (g as number));
  const layer2Y = useTransform([springMouseY, gravityScale], ([my, g]) => (my as number) * 0.15 * (g as number));
  const layer3X = useTransform([springMouseX, gravityScale], ([mx, g]) => (mx as number) * 0.35 * (g as number));
  const layer3Y = useTransform([springMouseY, gravityScale], ([my, g]) => (my as number) * 0.35 * (g as number));

  const layer1Z = useTransform(zZoomSpring, z => exploded ? -100 * z : 0);
  const layer2Z = useTransform(zZoomSpring, z => exploded ? -50 * z : 0);
  const layer4Z = useTransform(zZoomSpring, z => exploded ? 50 * z : 0);

  const combinedRotateX = useTransform([rotateX, springMouseY], ([rX, mY]) => {
     return (rX as number) - (mY as number) * 0.2;
  });
  
  const combinedRotateY = useTransform(springMouseX, mX => (mX as number) * 0.2);

  const velocityX = useVelocity(x);
  const velocityY = useVelocity(y);

  // Velocity-based motion blur during interactions
  const motionBlur = useTransform([velocityX, velocityY], ([vx, vy]) => {
     const speed = Math.sqrt((vx as number)**2 + (vy as number)**2);
     return speed > 5 ? `blur(${Math.min(speed / 80, 15)}px)` : 'blur(0px)';
  });

  useEffect(() => {
    // Reset rotations when mode switches
    x.set(0);
    y.set(0);
    mouseX.set(0);
    mouseY.set(0);
    scaleValue.set(1);
  }, [exploded, app.id]);

  const rAFRef = React.useRef<number | null>(null);

  const activePointers = React.useRef(new Map<number, { x: number, y: number }>());
  const initialPointersDist = React.useRef<number | null>(null);
  const initialPointersAngle = React.useRef<number | null>(null);

  const [ripples, setRipples] = useState<{ id: string, x: number, y: number, pressure: number }[]>([]);

  const handleWheel = (e: React.WheelEvent) => {
    const newScale = scaleValue.get() - e.deltaY * 0.001;
    scaleValue.set(Math.max(0.5, Math.min(newScale, 2))); // Clamp between 0.5 and 2
  };

  const canvasRef = useWebGLSurface(app.material, app.baseColor, exploded && !app.isPaused);

  useEffect(() => {
     return () => { if (rAFRef.current) cancelAnimationFrame(rAFRef.current); };
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
     triggerHapticInteraction(app.material);
     
     activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

     if (activePointers.current.size === 1) {
        scaleValue.set(0.92);
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const pressure = e.pressure || 0.5;
        
        const newRipple = { id: Date.now().toString() + Math.random(), x, y, pressure };
        setRipples(prev => [...prev, newRipple]);
        setTimeout(() => setRipples(prev => prev.filter(r => r.id !== newRipple.id)), 1000);
     } else if (activePointers.current.size === 2) {
        const pts = Array.from(activePointers.current.values()) as { x: number, y: number }[];
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        initialPointersDist.current = Math.sqrt(dx*dx + dy*dy);
        initialPointersAngle.current = Math.atan2(dy, dx);
     }
  }, [app.material, scaleValue]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const currentTarget = e.currentTarget;

    if (activePointers.current.has(e.pointerId)) {
       activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.current.size === 2 && initialPointersDist.current !== null && initialPointersAngle.current !== null && exploded) {
        const pts = Array.from(activePointers.current.values()) as { x: number, y: number }[];
        const dx = pts[0].x - pts[1].x;
        const dy = pts[0].y - pts[1].y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        const angle = Math.atan2(dy, dx);
        
        const zoomDelta = dist / initialPointersDist.current;
        zZoom.set(Math.max(0.5, Math.min(zoomDelta, 4))); 
        
        let angleDelta = angle - initialPointersAngle.current;
        rotateZ.set(-75 + (angleDelta * 180 / Math.PI));
    } else if (activePointers.current.size < 2) {
        if (rAFRef.current) cancelAnimationFrame(rAFRef.current);
        rAFRef.current = requestAnimationFrame(() => {
           const rect = currentTarget.getBoundingClientRect();
           const cx = rect.left + rect.width / 2;
           const cy = rect.top + rect.height / 2;
           mouseX.set(e.clientX - cx);
           mouseY.set(e.clientY - cy);
        });
    }
  };

  const handlePointerLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
     activePointers.current.delete(e.pointerId);
     if (activePointers.current.size < 2) {
        initialPointersDist.current = null;
        initialPointersAngle.current = null;
        if (activePointers.current.size === 0) {
           scaleValue.set(1);
           zZoom.set(1);
        }
     }
  };

  // -------------------------------------------------------------
  // Procedural SVG Filters
  // -------------------------------------------------------------
  const SvgProceduralFilters = () => (
    <svg width="0" height="0" className="absolute pointer-events-none">
      <defs>
        <filter id="crystalline" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 15 -5" in="noise" result="coloredNoise" />
          <feComposite operator="in" in="SourceGraphic" in2="coloredNoise" result="composite" />
          <feBlend mode="screen" in="composite" in2="SourceGraphic" />
        </filter>
        <filter id="scratches-heavy">
          <feTurbulence type="fractalNoise" baseFrequency="0.8 0.1" numOctaves="1" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 6 -2" in="noise" result="coloredNoise" />
          <feComposite operator="in" in="SourceGraphic" in2="coloredNoise" result="composite" />
          <feBlend mode="overlay" in="composite" in2="SourceGraphic" />
        </filter>
        <filter id="stone-cracks">
          <feTurbulence type="fractalNoise" baseFrequency="0.08 0.05" numOctaves="4" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 5 -2" in="noise" result="cracks" />
          <feComposite operator="in" in="SourceGraphic" in2="cracks" result="composite" />
          <feBlend mode="multiply" in="composite" in2="SourceGraphic" />
        </filter>
      </defs>
    </svg>
  );

  // -------------------------------------------------------------
  // Layer 1: Base Shadow/Aura
  // -------------------------------------------------------------
  const getAbyssShadow = () => {
    switch (app.material) {
      case 'MatteMetal':
      case 'AncientStone':
        return `0 30px 40px rgba(0,0,0,0.9), inset 0 0 40px rgba(0,0,0,0.8)`;
      case 'PolishedGlass':
        return `0 20px 40px ${app.baseColor}40`;
      case 'CosmicPlasma':
      case 'OrganicLiquid':
        return `0 0 60px ${app.baseColor}80`;
      case 'TextileFabric':
        return `0 15px 30px rgba(0,0,0,0.6)`;
      default:
        return '0 10px 20px rgba(0,0,0,0.5)';
    }
  };

  // -------------------------------------------------------------
  // Layer 2: Core Substrate (The Material Texture)
  // -------------------------------------------------------------
  const materialSubstrateStyle = React.useMemo((): React.CSSProperties => {
    const common: React.CSSProperties = {
      position: 'absolute',
      inset: 0,
      borderRadius: app.material === 'OrganicLiquid' ? '40% 60% 70% 30% / 40% 50% 60% 50%' : '1.5rem',
      overflow: 'hidden',
    };

    switch (app.material) {
      case 'MatteMetal':
        return {
          ...common,
          background: `linear-gradient(135deg, #3A3A3C 0%, #1C1C1E 100%)`,
          border: '1px solid #4A4A4C',
          boxShadow: `inset 0 0 20px rgba(0,0,0,1), inset 0 2px 2px rgba(255,255,255,0.1)`,
          filter: app.wearAndTear.includes('scratches') ? 'url(#scratches-heavy)' : 'none'
        };
      case 'PolishedGlass':
        return {
          ...common,
          background: `${app.baseColor}30`,
          backdropFilter: batteryLow ? 'blur(8px)' : 'blur(20px)',
          WebkitBackdropFilter: batteryLow ? 'blur(8px)' : 'blur(20px)',
          borderTop: '1px solid rgba(255,255,255,0.5)',
          borderLeft: '1px solid rgba(255,255,255,0.3)',
          borderRight: '1px solid rgba(0,0,0,0.2)',
          borderBottom: '1px solid rgba(0,0,0,0.4)',
          boxShadow: `inset 0 0 30px ${app.baseColor}60`,
          filter: 'url(#crystalline)'
        };
      case 'AncientStone':
        return {
          ...common,
          background: '#242526',
          border: '3px solid #18191A',
          boxShadow: `inset 0 0 50px rgba(0,0,0,0.9), inset 0 0 20px ${app.baseColor}40`,
          filter: 'url(#stone-cracks)'
        };
      case 'CosmicPlasma':
        return {
          ...common,
          background: `radial-gradient(circle at 50% 50%, ${app.baseColor} 0%, #050505 100%)`,
          border: `2px solid ${app.secondaryColor || app.baseColor}`,
          boxShadow: `inset 0 0 50px ${app.secondaryColor || app.baseColor}80`,
        };
      case 'TextileFabric':
        return {
          ...common,
          background: app.baseColor,
          opacity: 0.95,
          border: '1px dashed rgba(255,255,255,0.4)',
          boxShadow: 'inset 0 0 20px rgba(0,0,0,0.8)',
        };
      case 'OrganicLiquid':
        return {
          ...common,
          background: `linear-gradient(135deg, ${app.baseColor}, ${app.secondaryColor || '#000'})`,
          filter: 'blur(1px)',
        };
      default:
        return common;
    }
  }, [app.material, app.baseColor, app.secondaryColor, app.wearAndTear]);

  // -------------------------------------------------------------
  // Layer 3: Wear, Tear & Energy (Overlays)
  // -------------------------------------------------------------
  const wearAndTearLayers = React.useMemo(() => {
    return app.wearAndTear.map((wear, idx) => {
      if (wear === 'scratches') {
        return (
          <div
            key={'scratch' + idx}
            className="absolute inset-0 z-10 opacity-20 mix-blend-overlay pointer-events-none"
            style={{
              backgroundImage: `repeating-linear-gradient(45deg, transparent, transparent 10px, rgba(255,255,255,0.5) 10px, rgba(255,255,255,0.5) 11px)`,
            }}
          />
        );
      }
      if (wear === 'oxidation') {
        return (
          <div
            key={'rust' + idx}
            className="absolute inset-0 z-10 mix-blend-multiply opacity-60 pointer-events-none"
            style={{
              background: `radial-gradient(ellipse at top right, #502A18 0%, transparent 50%), radial-gradient(ellipse at bottom left, #3A1B0B 0%, transparent 50%)`,
            }}
          />
        );
      }
      if (wear === 'cracks') {
        // Handled by procedural filters in the substrate
        return null;
      }
      if (wear === 'tears') {
        return (
           <div key={'tears' + idx} className="absolute -left-2 top-10 w-6 h-12 bg-[#0A0E12] rounded-full rotate-12 rotate-[-5deg] pointer-events-none" />
        );
      }
      if (wear === 'glow-lines') {
        const isPaused = app.isPaused;
        return (
          <motion.div
            key={'glow' + idx}
            className="absolute inset-x-0 h-[2px] z-10 opacity-80 pointer-events-none"
            style={{
              background: `linear-gradient(90deg, transparent, ${app.secondaryColor || '#FFF'}, transparent)`,
              boxShadow: `0 0 10px ${app.secondaryColor || '#FFF'}`,
              top: '50%'
            }}
            animate={isPaused ? { top: '50%', opacity: 0.5 } : { 
               top: ['-10%', '110%'],
               opacity: [0, 0.8, 0] 
            }}
            transition={isPaused ? {} : {
              duration: app.breathingSpeed * 1.5,
              repeat: Infinity,
              ease: 'easeInOut'
            }}
          />
        );
      }
      return null;
    });
  }, [app.wearAndTear, app.isPaused, app.secondaryColor, app.breathingSpeed]);

  // -------------------------------------------------------------
  // Substrate animations (Breathing)
  // -------------------------------------------------------------
  const getSubstrateAnimationParams = () => {
    if (app.isPaused) return { scale: 1, rotate: 0, opacity: 1 };
    
    // Tier-based amplitude adjustments
    const baseAmp = app.tier === 'Essential' ? 1.05 : app.tier === 'Secondary' ? 1.03 : 1.01;
    const plasmaAmp = app.tier === 'Essential' ? 1.15 : app.tier === 'Secondary' ? 1.1 : 1.05;

    switch(app.material) {
      case 'OrganicLiquid':
        return {
          scale: exploded ? 1 : [1, baseAmp, 1],
          rotate: exploded ? 0 : [0, 5, -3, 0],
          borderRadius: exploded 
              ? '40% 60% 70% 30% / 40% 50% 60% 50%' 
              : ['40% 60% 70% 30% / 40% 50% 60% 50%', '60% 40% 30% 70% / 50% 60% 40% 50%', '40% 60% 70% 30% / 40% 50% 60% 50%']
        }
      case 'CosmicPlasma':
        return {
          scale: exploded ? 1 : [1, plasmaAmp, 1],
          opacity: exploded ? 0.9 : [0.7, 1, 0.7]
        }
      default:
        return {
           scale: exploded ? 1 : [1, baseAmp, 1]
        }
    }
  };

  const getTransitionParams = () => {
     if (app.isPaused) return {};
     const speedMod = app.tier === 'Essential' ? 0.8 : app.tier === 'Secondary' ? 1 : 1.5;
     const dur = Math.max(1, app.breathingSpeed * speedMod * (batteryLow ? 2 : 1));
     return {
        duration: dur,
        repeat: Infinity,
        ease: batteryLow ? 'steps(3)' : 'easeInOut'
     };
  };

  return (
    <motion.div 
      style={{ width: size, height: size, perspective: 1400, scale }} 
      className="relative group select-none cursor-grab active:cursor-grabbing touch-none"
      drag
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      dragElastic={0.8}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onDrag={(event, info) => {
        x.set(x.get() + info.delta.x * 0.5);
        y.set(y.get() + info.delta.y * 0.5);
      }}
    >
      <SvgProceduralFilters />
      <motion.div
        className="w-full h-full relative"
        style={{ 
          willChange: 'transform',
          transformStyle: 'preserve-3d',
          rotateX: combinedRotateX, 
          rotateY: combinedRotateY,
          rotateZ: exploded ? rotateZ : 0,
          filter: motionBlur
        }}
        initial={{ rotateX: 0, rotateZ: 0 }}
        animate={{
          rotateZ: exploded ? rotateZ.get() : 0,
        }}
        transition={{ duration: 0.8, type: 'spring', bounce: 0.2 }}
      >
        {/* Layer 1: Abyss Shadow */}
        <motion.div
          className="absolute inset-0 rounded-[1.5rem]"
          style={{
            background: '#020202',
            boxShadow: getAbyssShadow(),
            filter: batteryLow ? 'blur(4px)' : 'blur(10px)',
            borderRadius: app.material === 'OrganicLiquid' ? '50%' : '1.5rem',
            x: layer1X,
            y: layer1Y,
            z: layer1Z
          }}
          transition={{ duration: 0.8, type: 'spring', bounce: 0.2 }}
        />

        {/* Base Canvas defining the material */}
        <motion.div
          className="absolute inset-0 transform-style-3d"
          style={{
             x: layer2X,
             y: layer2Y,
             z: layer2Z
          }}
          transition={{ duration: 0.8, type: 'spring', bounce: 0.2 }}
        >
          {/* Substrate */}
          <motion.div
            style={materialSubstrateStyle}
            animate={getSubstrateAnimationParams()}
            transition={getTransitionParams()}
          >
            {/* GPU procedural noise surface */}
            <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none mix-blend-screen opacity-50" width={120} height={120} />
            
            {/* Wear and Tear */}
            {wearAndTearLayers}
            {/* Fabric texture if textile */}
            {app.material === 'TextileFabric' && (
              <div 
                 className="absolute inset-0 opacity-20 pointer-events-none mix-blend-multiply" 
                 style={{ backgroundImage: `radial-gradient(#111 1px, transparent 1px)`, backgroundSize: '4px 4px' }} 
              />
            )}
            {/* Stone Noise */}
             {app.material === 'AncientStone' && (
              <div 
                 className="absolute inset-0 opacity-15 pointer-events-none mix-blend-overlay" 
                 style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} 
              />
            )}
          </motion.div>
        </motion.div>


        {/* Liquid Touch Ripples Overlay */}
        <motion.div 
          className="absolute inset-0 overflow-hidden pointer-events-none" 
          style={{ 
             borderRadius: app.material === 'OrganicLiquid' ? '50%' : '1.5rem',
             z: layer4Z
          }}
        >
          <AnimatePresence>
             {ripples.map(ripple => {
                 const sizeMult = Math.max(1, ripple.pressure * 2);
                 return (
                 <motion.div
                     key={ripple.id}
                     initial={{ scale: 0, opacity: 0.6 * ripple.pressure }}
                     animate={{ scale: (app.material === 'OrganicLiquid' ? 6 : 4) * sizeMult, opacity: 0 }}
                     exit={{ opacity: 0 }}
                     transition={{ type: "spring", stiffness: 120, damping: 14, mass: 1 }}
                     style={{
                         position: 'absolute',
                         left: ripple.x,
                         top: ripple.y,
                         width: app.material === 'OrganicLiquid' ? 60 : 40,
                         height: app.material === 'OrganicLiquid' ? 60 : 40,
                         marginLeft: app.material === 'OrganicLiquid' ? -30 : -20,
                         marginTop: app.material === 'OrganicLiquid' ? -30 : -20,
                         borderRadius: '50%',
                         backgroundColor: app.material === 'CosmicPlasma' ? app.baseColor : (app.secondaryColor || '#FFF'),
                         mixBlendMode: app.material === 'OrganicLiquid' ? 'screen' : 'overlay',
                         willChange: 'transform, opacity',
                     }}
                 />
             )})}
          </AnimatePresence>
        </motion.div>

        {/* Layer 3: Central Symbol Container */}
        <motion.div
          className="absolute inset-0 flex items-center justify-center transform-style-3d pointer-events-none"
          style={{
             x: layer3X,
             y: layer3Y,
             z: layer4Z,
             scale: gravityScale
          }}
          transition={{ duration: 0.8, type: 'spring', bounce: 0.2 }}
        >
          {/* Inner floating emblem shadow/glow */}
          <div 
             className="absolute"
             style={{
               width: size * 0.5,
               height: size * 0.5,
               borderRadius: '50%',
               background: app.baseColor,
               filter: batteryLow ? 'blur(8px)' : 'blur(20px)',
               opacity: app.material === 'MatteMetal' || app.material === 'AncientStone' ? 0.3 : 0.6
             }}
          />

          <motion.div
             animate={app.isPaused ? { translateZ: exploded ? 20 : 0, opacity: exploded ? 1 : 0.8 } : { 
                translateZ: exploded ? 20 : [0, app.tier === 'Essential' ? 8 : 4, 0],
                opacity: exploded ? 1 : [0.8, 1, 0.8]
             }}
             transition={getTransitionParams()}
          >
            <IconCmp 
                size={size * 0.45} 
                color={app.material === 'CosmicPlasma' ? '#FFFFFF' : (app.material === 'MatteMetal' ? app.secondaryColor || app.baseColor : '#FFFFFF')} 
                strokeWidth={app.material === 'AncientStone' ? 2.5 : 1.5} 
                style={{ 
                  filter: app.material === 'MatteMetal' || app.material === 'AncientStone' 
                     ? `drop-shadow(0 2px 5px rgba(0,0,0,0.8))` 
                     : `drop-shadow(0 0 12px ${app.baseColor})`
                }} 
            />
          </motion.div>
          
        </motion.div>
      </motion.div>
    </motion.div>
  );
});
