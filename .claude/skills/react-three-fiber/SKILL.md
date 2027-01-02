---
name: react-three-fiber
description: Build declarative, high-performance 3D WebGL scenes in React using @react-three/fiber (R3F) and Three.js. Use when creating interactive 3D canvases, meshes, shaders, lighting, cameras, or animated 3D UI in React or Next.js projects.
---

# React Three Fiber (`@react-three/fiber`)

- **Repository:** https://github.com/pmndrs/react-three-fiber
- **License:** MIT License (Copyright © Poimandres / Paul Henschel and contributors)

## Installation & Version Compatibility

Match `@react-three/fiber` strictly to your React major version:

| React Version | `@react-three/fiber` | Command |
| :--- | :--- | :--- |
| React 19 | `^9.0.0` | `npm i three @react-three/fiber@^9 && npm i -D @types/three` |
| React 18 | `^8.0.0` | `npm i three @react-three/fiber@^8 && npm i -D @types/three` |

Optional companion ecosystem packages: `@react-three/drei`, `@react-three/postprocessing`, `three-stdlib`.

## Core Usage Pattern

```tsx
import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type * as THREE from 'three';

function SpinningBox() {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((_state, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * 0.6;
    }
  });

  return (
    <mesh ref={meshRef}>
      <boxGeometry args={[1.5, 1.5, 1.5]} />
      <meshStandardMaterial color="#f5f5f5" roughness={0.35} metalness={0.2} />
    </mesh>
  );
}

export function Scene() {
  return (
    <div style={{ width: '100%', height: '100vh' }}>
      <Canvas dpr={[1, 2]} camera={{ position: [0, 0, 4], fov: 45 }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 5, 5]} intensity={1.2} />
        <SpinningBox />
      </Canvas>
    </div>
  );
}
```

## Best Practices

1. **Always size the parent container** around `<Canvas>` (`width` & `height`) so the WebGL canvas does not collapse to `0px`.
2. **Never call `setState` inside `useFrame`** — mutate refs (`meshRef.current`, uniforms, camera) directly for 60fps performance.
3. **Cap pixel ratio** with `dpr={[1, 2]}` to keep frame rates smooth on high-DPI mobile screens.
4. **Use `Suspense` for async loaders** (`useLoader`, GLTF models, HDRI environments) and `InstancedMesh` when rendering large numbers of identical geometries.
5. **Next.js App Router:** Mark components using `<Canvas>` or R3F hooks with `'use client'`, and use React 19 + `@react-three/fiber@^9`.
6. **Cleanup:** R3F automatically disposes geometries/materials declared in JSX on unmount; manually dispose imperatively created Three.js resources in `useEffect` cleanup.
