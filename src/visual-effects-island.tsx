import React, { Component, useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ShaderGradient, ShaderGradientCanvas } from '@shadergradient/react';
import { LiquidMetal } from '@paper-design/shaders-react';

// Sculpted transparent monogram mark (editorial 4-point chrome nail star) for Paper Shaders LiquidMetal
const STUDIO_CHROME_MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
  <path d="M128 16C136 86 170 120 240 128C170 136 136 170 128 240C120 170 86 136 16 128C86 120 120 86 128 16Z" fill="#000000"/>
  <circle cx="192" cy="64" r="14" fill="#000000"/>
  <circle cx="64" cy="192" r="10" fill="#000000"/>
</svg>`;

const STUDIO_CHROME_MARK_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  STUDIO_CHROME_MARK_SVG,
)}`;

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererParam = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(rendererParam) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function hasWebGL2Support(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return reduced;
}

interface BoundaryProps {
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class ShaderErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    // Gracefully degrade to static fallback if WebGL context cannot be created
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

function SilkShaderGradientBackdrop({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '160px 0px', threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shouldAnimate = !reducedMotion && !isSoftwareGl && isVisible;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    >
      {isVisible && (
        <ShaderErrorBoundary fallback={null}>
          <ShaderGradientCanvas
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
            pixelDensity={isSoftwareGl ? 1 : 1.5}
            fov={45}
            pointerEvents="none"
            lazyLoad={false}
          >
            <ShaderGradient
              control="props"
              type="waterPlane"
              animate={shouldAnimate ? 'on' : 'off'}
              uTime={1.6}
              uSpeed={0.16}
              uStrength={1.55}
              uDensity={1.35}
              uFrequency={3.2}
              uAmplitude={0}
              color1="#f7f2ed"
              color2="#eadfd6"
              color3="#d7c7bc"
              lightType="3d"
              brightness={1.18}
              reflection={0.28}
              grain="off"
              cAzimuthAngle={180}
              cPolarAngle={92}
              cDistance={3.4}
              cameraZoom={1}
              positionX={0}
              positionY={0}
              positionZ={0}
              rotationX={0}
              rotationY={0}
              rotationZ={0}
            />
          </ShaderGradientCanvas>
        </ShaderErrorBoundary>
      )}
    </div>
  );
}

function LiquidMetalStudioEmblem({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: '120px 0px', threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fallbackSvg = (
    <svg
      width="56"
      height="56"
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', margin: '0 auto' }}
    >
      <defs>
        <linearGradient id="blondie-chrome-fallback" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1b1b1b" />
          <stop offset="45%" stopColor="#8c847d" />
          <stop offset="70%" stopColor="#e8e2dc" />
          <stop offset="100%" stopColor="#262626" />
        </linearGradient>
      </defs>
      <path
        d="M128 16C136 86 170 120 240 128C170 136 136 170 128 240C120 170 86 136 16 128C86 120 120 86 128 16Z"
        fill="url(#blondie-chrome-fallback)"
      />
      <circle cx="192" cy="64" r="14" fill="url(#blondie-chrome-fallback)" />
      <circle cx="64" cy="192" r="10" fill="url(#blondie-chrome-fallback)" />
    </svg>
  );

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      style={{
        width: 72,
        height: 72,
        margin: '0 auto',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {isVisible ? (
        <ShaderErrorBoundary fallback={fallbackSvg}>
          <LiquidMetal
            image={STUDIO_CHROME_MARK_URI}
            fit="contain"
            colorBack="#00000000"
            colorTint="#ded4cb"
            repetition={2.6}
            softness={0.2}
            shiftRed={0.22}
            shiftBlue={0.26}
            distortion={0.1}
            contour={0.45}
            angle={68}
            scale={0.88}
            speed={reducedMotion || isSoftwareGl ? 0 : 0.65}
            frame={1800}
            style={{ width: 72, height: 72 }}
          />
        </ShaderErrorBoundary>
      ) : (
        fallbackSvg
      )}
    </div>
  );
}

const mountedRoots: Root[] = [];

export function initStudioVisualEffects(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (!hasWebGL2Support()) return () => {};

  const isSoftwareGl = detectSoftwareWebGL();

  const gradientHost = document.getElementById('shader-gradient-cta-mount');
  if (gradientHost && !gradientHost.dataset.effectsMounted) {
    gradientHost.dataset.effectsMounted = 'true';
    const root = createRoot(gradientHost);
    root.render(<SilkShaderGradientBackdrop isSoftwareGl={isSoftwareGl} />);
    mountedRoots.push(root);
  }

  const emblemHost = document.getElementById('liquid-metal-emblem-mount');
  if (emblemHost && !emblemHost.dataset.effectsMounted) {
    emblemHost.dataset.effectsMounted = 'true';
    const root = createRoot(emblemHost);
    root.render(<LiquidMetalStudioEmblem isSoftwareGl={isSoftwareGl} />);
    mountedRoots.push(root);
  }

  return () => {
    while (mountedRoots.length > 0) {
      const r = mountedRoots.pop();
      try {
        r?.unmount();
      } catch {
        // Ignore unmount errors
      }
    }
  };
}

// Auto-mount cleanly once DOM is ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initStudioVisualEffects();
    }, { once: true });
  } else {
    initStudioVisualEffects();
  }
}
