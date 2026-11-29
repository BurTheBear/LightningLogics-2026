import type * as THREE from "three";

export interface PostFXPipeline {
  readonly render: (intensity?: number | boolean) => void;
  readonly resize: (width: number, height: number, pixelRatio: number) => void;
  readonly dispose: () => void;
  readonly isDisposed?: () => boolean;
}

const NOOP_RESIZE = (): void => {};

/**
 * Direct single-pass WebGL2 MSAA studio render pipeline (strictly on-demand).
 * Allocates zero intermediate WebGLRenderTargets, preserves the renderer's active
 * tone-mapping (ACESFilmic / AgX), toneMappingExposure, and outputColorSpace
 * untouched without double-tone-mapping or framebuffer readback stalls, and uses
 * type-only Three.js imports so production builds emit 0 B into the Hero bundle
 * when unused.
 */
export function createPostFX(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
): PostFXPipeline {
  let disposed = false;
  let activeRenderer: THREE.WebGLRenderer | null = renderer;
  let activeScene: THREE.Scene | null = scene;
  let activeCamera: THREE.Camera | null = camera;
  let activeGl: WebGLRenderingContext | WebGL2RenderingContext | null =
    typeof renderer.getContext === "function" ? renderer.getContext() : null;

  const render = (): void => {
    if (disposed || !activeRenderer || !activeScene || !activeCamera) {
      return;
    }
    if (activeGl?.isContextLost?.()) {
      return;
    }
    activeRenderer.render(activeScene, activeCamera);
  };

  const dispose = (): void => {
    if (disposed) {
      return;
    }
    disposed = true;
    activeRenderer = null;
    activeScene = null;
    activeCamera = null;
    activeGl = null;
  };

  const isDisposed = (): boolean => disposed;

  return { render, resize: NOOP_RESIZE, dispose, isDisposed };
}
