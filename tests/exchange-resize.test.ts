import { Group, Mesh, type Material, type BufferGeometry } from "three";
import { expect, it, vi } from "vitest";
import { ExchangeScene } from "@/components/exchange/scene";

it("releases every replaced board and plug resource once on resize", () => {
  const anchor = { isConnected: true, offsetWidth: 680, offsetHeight: 300, dataset: {}, closest: () => null };
  vi.stubGlobal("document", { documentElement: { toggleAttribute: vi.fn() } });
  try {
    // Exercise real model creation and placement without constructing a WebGL context.
    const scene: ExchangeScene = Object.assign(Object.create(ExchangeScene.prototype), {
      anchor, desk: new Group(), shadow: new Group(), plug: new Group(), navi: { group: new Group() },
      lean: { x: 0, y: 0 }, width: 900, height: 600, top: 0,
    });
    scene["placeBoard"](0);
    const dispose = new Map<Material | BufferGeometry, () => void>();
    scene["desk"].traverse((node) => {
      if (!(node instanceof Mesh)) return;
      for (const item of [node.geometry, node.material]) {
        if (!dispose.has(item)) dispose.set(item, vi.spyOn(item, "dispose"));
      }
    });
    expect(dispose.size).toBeGreaterThan(0);
    scene["placeBoard"](1);
    for (const spy of dispose.values()) expect(spy).not.toHaveBeenCalled();
    anchor.offsetWidth = 740;
    scene["placeBoard"](2);
    for (const spy of dispose.values()) expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
