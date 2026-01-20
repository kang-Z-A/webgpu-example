# Vue 3 + TypeScript + Vite

## Three.js Version Information

The current project uses Three.js version: **0.182.0**

## Performance and Rendering Observations

1. **Shadow Appearance**
   - **Version 0.170**: Shadows rendered by Three.js WebGL are relatively soft and realistic.
   - **Version 0.182**: Shadow appearance is relatively less realistic compared to version 0.170.

2. **WebGPU Performance Issues**
   - In **version 0.182**, the frame rate performance of WebGPU when loading models is even worse than standard Three.js (WebGL).
   - When **Post-processing** is enabled, the frame rate drop is even more severe.
   - You can use the path `public/threejs/building.glb` for testing and verification.
