import type * as THREE from "three/webgpu";

interface Backend {
  createRenderPipeline: (drawn: object, promises: Promise<unknown>[] | null) => void;
}

export async function rehearse(
  renderer: THREE.WebGPURenderer,
  perform: () => void,
  onProgress: (share: number) => void,
): Promise<void> {
  const backend = renderer.backend as unknown as Backend;
  const { createRenderPipeline } = backend;
  const waiting: Promise<unknown>[] = [];
  backend.createRenderPipeline = (drawn, promises) => {
    createRenderPipeline.call(backend, drawn, promises ?? waiting);
  };
  try {
    perform();
  } finally {
    backend.createRenderPipeline = createRenderPipeline;
  }
  let ready = 0;
  await Promise.all(
    waiting.map(async (pipeline) => {
      await pipeline;
      ready += 1;
      onProgress(ready / waiting.length);
    }),
  );
}
