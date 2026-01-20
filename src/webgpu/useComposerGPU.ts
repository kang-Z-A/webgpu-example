import * as THREE from 'three/webgpu';
import { pass, uniform, time, oscSine } from 'three/tsl';
import { outline } from 'three/addons/tsl/display/OutlineNode.js';

type ComposerOptions = {
    renderer: THREE.WebGPURenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    highlightColor: string | number,
}

export function useComposerHook(options: ComposerOptions) {
    const { renderer, scene, camera, highlightColor } = options
    const edgeStrength = uniform(16.0);
    const edgeGlow = uniform(1.0);
    const edgeThickness = uniform(3.0);
    const pulsePeriod = uniform(2.0);
    const visibleEdgeColor = uniform(new THREE.Color(highlightColor));
    const hiddenEdgeColor = uniform(new THREE.Color(highlightColor));

    let outlinePass = outline(scene, camera, {
        edgeGlow,
        edgeThickness
    });
    const { visibleEdge, hiddenEdge } = outlinePass;

    const period = time.div(pulsePeriod).mul(2);
    const osc = oscSine(period).mul(.5).add(.5); // osc [ 0.5, 1.0 ]

    const outlineColor = visibleEdge.mul(visibleEdgeColor).add(hiddenEdge.mul(hiddenEdgeColor)).mul(edgeStrength);
    const outlinePulse = pulsePeriod.greaterThan(0).select(outlineColor.mul(osc), outlineColor);

    // postprocessing
    const scenePass = pass(scene, camera).toInspector('Color');

    const postProcessing = new THREE.PostProcessing(renderer);
    postProcessing.outputNode = outlinePulse.add(scenePass);

    return {
        outlinePass,
        postProcessing
    }
}