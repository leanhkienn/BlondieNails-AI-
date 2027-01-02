---
name: liquid-logo
description: Render animated chrome and liquid-metal shader effects on logos, SVGs, or shapes using the LiquidMetal component from Paper Shaders (@paper-design/shaders-react). Use when building iridescent liquid-metal logo animations or metallic WebGL visuals.
---

# Liquid Logo — Paper Shaders `LiquidMetal`

- **Shaders Repository (Use This):** https://github.com/paper-design/shaders
- **Component Docs:** https://shaders.paper.design (verified React component name: **`LiquidMetal`**)
- **Reference Demo Repository:** https://github.com/paper-design/liquid-logo

## Licenses (Important Distinction)

- **`@paper-design/shaders-react` & `@paper-design/shaders` (`paper-design/shaders`):** **Apache License 2.0** — commercially permissive for websites, apps, games, templates, and products (no visible attribution required; preserve `LICENSE` and `NOTICE` if redistributing library code).
- **`paper-design/liquid-logo` (standalone web app repo):** **PolyForm Shield 1.0.0** — source-available with non-compete restrictions. **Always implement the effect via `@paper-design/shaders-react` (`LiquidMetal`), not by copying code from the `liquid-logo` app repo.**

## Installation (Pin Exact Version)

Paper Shaders uses `0.0.x` versioning where breaking changes can ship between patch versions. **Always pin the exact version (no `^` or `~`):**

```bash
npm install --save-exact @paper-design/shaders-react@0.0.84
```

*(If using the framework-agnostic WebGL core directly, pin `@paper-design/shaders@0.0.84`.)*

In `package.json`:
```json
{
  "dependencies": {
    "@paper-design/shaders-react": "0.0.84"
  }
}
```

## Basic Usage (`LiquidMetal`)

```tsx
'use client'; // Required in Next.js App Router

import { LiquidMetal } from '@paper-design/shaders-react';

export function LiquidMetalLogo({ logoSrc }: { logoSrc: string }) {
  return (
    <LiquidMetal
      width={640}
      height={640}
      image={logoSrc}
      fit="contain"
      colorBack="#0b0b0b"
      colorTint="#ffffff"
      repetition={2}
      softness={0.15}
      shiftRed={0.3}
      shiftBlue={0.3}
      distortion={0.07}
      contour={0.4}
      angle={70}
      speed={1}
      scale={0.8}
    />
  );
}
```

## `LiquidMetal` Props Reference (Verified on `shaders.paper.design`)

| Prop | Type | Recommended Range / Values | Description |
| :--- | :--- | :--- | :--- |
| `image` | `string \| HTMLImageElement` | Transparent PNG or SVG URL | Logo/image mask (transparent background required). |
| `shape` | `'none' \| 'circle' \| 'daisy' \| 'diamond' \| 'metaballs'` | Enum | Built-in mask shape when not using a custom `image` (`'none'` fills canvas). |
| `fit` | `string` | `'contain'` / `'cover'` | Scaling mode when `image` mask is supplied. |
| `colorBack` | `string` | Hex / RGB / HSL | Background color behind the metallic shape. |
| `colorTint` | `string` | Hex / RGB / HSL | Color-burn tint overlay on the metal surface. |
| `repetition` | `number` | `1` – `10` | Stripe/reflection pattern density. |
| `contour` | `number` | `0` – `1` | Edge contour distortion around the logo silhouette. |
| `distortion` | `number` | `0` – `1` | Noise warp applied to the reflection stripes. |
| `softness` | `number` | `0` – `1` (`>= 0`) | Transition sharpness (`0` crisp chrome, `1` soft satin). |
| `angle` | `number` | `-360` – `360` | Angle of reflection flow. |
| `shiftRed` | `number` | `-1` – `1` | Red-channel chromatic dispersion. |
| `shiftBlue` | `number` | `-1` – `1` | Blue-channel chromatic dispersion. |
| `speed` | `number` | `0` – `5` | Animation speed (`0` freezes animation). |
| `frame` | `number` | Any number | Initial frame / static timestamp when `speed={0}`. |
| `scale` | `number` | `0.01` – `4` | Zoom scale of the liquid pattern. |
| `width` / `height` | `number` | Pixels | Canvas dimensions. |

## Implementation Tips

1. **Logo Mask Requirement:** Always supply a high-contrast SVG or PNG with a **transparent background** (`image`), otherwise the entire rectangular bounding box becomes metallic.
2. **Reduced Motion:** Set `speed={0}` (with a curated `frame`) when `prefers-reduced-motion: reduce` is enabled.
3. **Zero Dependencies:** `@paper-design/shaders-react` uses pure WebGL2 directly—no Three.js required.
