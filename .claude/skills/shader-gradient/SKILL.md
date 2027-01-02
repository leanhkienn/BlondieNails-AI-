---
name: shader-gradient
description: Render customizable animated 3D WebGL shader gradients in React and Next.js using @shadergradient/react (Shader Gradient v2). Use when adding fluid, interactive, or hero background 3D gradients with Three.js and React Three Fiber.
---

# Shader Gradient (`@shadergradient/react`)

- **Repository:** https://github.com/ruucm/shadergradient
- **License:** MIT License (© ruucm, stone-skipper)
- **Package Version (v2):** `@shadergradient/react@2.4.20` (v2 exports only core renderers `ShaderGradientCanvas` and `ShaderGradient`; optional UI controls live in `@shadergradient/ui`).

## Compatibility Matrix (Follow Strictly)

Choose `react`, `@react-three/fiber`, and `three` (`>=0.158.0`) according to the official README Compatibility Matrix:

| Environment | `react` | `@react-three/fiber` | `three` |
| :--- | :--- | :--- | :--- |
| **Next.js 15 — App Router** | `^19.0.0` | `^9.0.0` | `>=0.158.0` |
| **Next.js 14 / Next.js 15 Pages Router / Vite / SPA** | `^18.0.0` | `^8.0.0` | `>=0.158.0` |
| **Next.js 14 / Next.js 15 Pages Router / Vite / SPA (React 19)** | `^19.0.0` | `^9.0.0` | `>=0.158.0` |

> **Critical Next.js 15 App Router note:** Always pair **React 19 + `@react-three/fiber@^9.0.0`**. R3F v8 is incompatible with the App Router's vendored React 19 canary. No custom `next.config` aliases or `transpilePackages` entries are needed when using the matrix above.

## Installation

### React 19 / Next.js 15 App Router / Vite (React 19)
```bash
npm i @shadergradient/react @react-three/fiber@^9.0.0 three@^0.158.0 three-stdlib camera-controls
npm i -D @types/three
```

### React 18 / Next.js 14 / Vite (React 18)
```bash
npm i @shadergradient/react @react-three/fiber@^8.0.0 three@^0.158.0 three-stdlib camera-controls
npm i -D @types/three
```

## Basic Usage

```tsx
'use client'; // Required in Next.js App Router

import { ShaderGradientCanvas, ShaderGradient } from '@shadergradient/react';

export function GradientBackground() {
  return (
    <div style={{ position: 'relative', width: '100%', height: '100vh' }}>
      <ShaderGradientCanvas
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
        }}
        pixelDensity={1.5}
        fov={45}
      >
        <ShaderGradient
          control="query"
          urlString="https://www.shadergradient.co/customize?animate=on&color1=%23606080&color2=%238d7dca&color3=%23212121"
        />
      </ShaderGradientCanvas>
    </div>
  );
}
```

## Direct Props Mode (Without URL String)

Set `control="props"` on `<ShaderGradient />` to pass props directly (e.g., `type="waterPlane" | "plane" | "sphere"`, `animate="on" | "off"`, `color1`, `color2`, `color3`, `uSpeed`, `uStrength`, `uDensity`, `cDistance`, `grain="on" | "off"`).

## Performance & UX Guidelines

1. Always give the outer container explicit dimensions and set `pointerEvents: 'none'` on background canvases so foreground buttons remain clickable.
2. Keep `pixelDensity` at `1`–`1.5` on full-bleed hero backgrounds for smooth mobile rendering.
3. Respect `prefers-reduced-motion` by toggling `animate="off"` when reduced motion is requested.
