---
name: liquid-glass-js
description: Add Apple-inspired WebGL Liquid Glass refractive UI containers and buttons to web pages using dashersw/liquid-glass-js. Use when building frosted, refractive, real-time backdrop-distorting glass surfaces in vanilla JS or web apps.
---

# Liquid Glass JS (`dashersw/liquid-glass-js`)

- **Repository:** https://github.com/dashersw/liquid-glass-js
- **License:** MIT License

## Overview & Setup

`liquid-glass-js` is a lightweight vanilla JavaScript + WebGL library that renders real-time refractive glass panels (`Container`) and interactive glass buttons (`Button`) by sampling the underlying page via `html2canvas` and applying custom WebGL fragment shaders.

### Required Assets & Dependency

Include the repository stylesheets (`styles.css`, `glass.css`), scripts (`container.js`, `button.js`), and its sole runtime dependency (`html2canvas`):

```html
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="glass.css" />

<script src="https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js"></script>
<script src="container.js"></script>
<script src="button.js"></script>
```

## Basic Usage

```js
// Parent glass container
const container = new Container({
  borderRadius: 24,
  type: 'pill', // 'rounded' | 'circle' | 'pill'
  tintOpacity: 0.3,
});

// Nested glass buttons
const primaryBtn = new Button({
  text: 'Action',
  size: 24,
  type: 'pill',
  onClick: () => console.log('Clicked'),
});

const iconBtn = new Button({
  text: '✓',
  size: 24,
  type: 'circle',
});

container.addChild(primaryBtn);
container.addChild(iconBtn);
document.body.appendChild(container.element);
```

## API & Options

### `Container` Options

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `borderRadius` | `number` | `48` | Corner radius in pixels. |
| `type` | `'rounded' \| 'circle' \| 'pill'` | `'rounded'` | Glass shape geometry. |
| `tintOpacity` | `number` | — | Strength of the tint/gradient overlay (`0` – `1.0`). |

### `Button` Options

Extends `Container` and adds `text` (`string`), `size` (`number`), and `onClick` (`() => void`).

### WebGL Shader Uniform Ranges

| Parameter | Range | Purpose |
| :--- | :--- | :--- |
| Edge Intensity | `0 – 0.1` | Refraction strength along borders |
| Rim Intensity | `0 – 0.2` | Specular rim light brightness |
| Base Intensity | `0 – 0.05` | Center lens distortion |
| Edge Distance | `0.05 – 0.5` | Edge refraction falloff |
| Rim Distance | `0.1 – 2.0` | Rim highlight falloff |
| Base Distance | `0.05 – 0.3` | Base distortion falloff |
| Corner Boost | `0 – 0.1` | Extra corner refraction |
| Ripple Effect | `0 – 0.5` | Surface ripple distortion |
| Blur Radius | `1 – 15` | Backdrop blur kernel size |
| Tint Opacity | `0 – 1.0` | Glass tint overlay opacity |

## Implementation Tips

1. Because backdrop sampling uses `html2canvas`, avoid placing cross-origin images without CORS headers behind glass elements or WebGL textures may be tainted.
2. Keep the number of simultaneous WebGL glass instances modest on mobile devices and respect `prefers-reduced-motion` where appropriate.
