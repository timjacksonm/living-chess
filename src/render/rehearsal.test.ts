import { describe, expect, it } from "vitest";
import type * as THREE from "three/webgpu";
import { rehearse } from "./rehearsal.ts";

function theatre() {
  const doors: (() => void)[] = [];
  const backend = {
    createRenderPipeline: (_: object, promises: Promise<unknown>[] | null) => {
      if (!promises) throw new Error("this would freeze the picture");
      promises.push(
        new Promise<void>((resolve) => {
          doors.push(resolve);
        }),
      );
    },
  };
  return { backend, doors, renderer: { backend } as unknown as THREE.WebGPURenderer };
}

describe("the rehearsal", () => {
  it("prepares in the background what a frame needs", async () => {
    const { backend, doors, renderer } = theatre();
    const { createRenderPipeline } = backend;
    const shares: number[] = [];
    let over = false;
    const done = rehearse(
      renderer,
      () => {
        for (const part of [{}, {}]) backend.createRenderPipeline(part, null);
      },
      (share) => shares.push(share),
    ).then(() => {
      over = true;
    });
    expect(backend.createRenderPipeline).toBe(createRenderPipeline);
    doors[0]?.();
    await new Promise((resolve) => setTimeout(resolve));
    expect([shares, over]).toEqual([[0.5], false]);
    doors[1]?.();
    await done;
    expect(shares).toEqual([0.5, 1]);
  });

  it("gives the backend back even when the frame fails", async () => {
    const { backend, renderer } = theatre();
    const { createRenderPipeline } = backend;
    const failing = rehearse(
      renderer,
      () => {
        throw new Error("no light");
      },
      () => undefined,
    );
    await expect(failing).rejects.toThrow("no light");
    expect(backend.createRenderPipeline).toBe(createRenderPipeline);
  });
});
