import { Group, Mesh, Vector3, type Material, type BufferGeometry } from "three";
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
    const resources = new Set<Material | BufferGeometry>();
    scene["desk"].traverse((node) => {
      if (!(node instanceof Mesh)) return;
      resources.add(node.geometry);
      for (const material of Array.isArray(node.material) ? node.material : [node.material])
        resources.add(material);
    });
    expect(resources.size).toBeGreaterThan(0);
    for (const resource of resources) vi.spyOn(resource, "dispose");
    scene["placeBoard"](1);
    for (const resource of resources) expect(resource.dispose).not.toHaveBeenCalled();
    anchor.offsetWidth = 740;
    scene["placeBoard"](2);
    for (const resource of resources) expect(resource.dispose).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("stops requesting plug frames after placement in reduced motion", () => {
  const scene: ExchangeScene = Object.assign(Object.create(ExchangeScene.prototype), {
    still: true, board: { radius: 1, jacks: [] }, navi: { arm: new Group(), head: new Group() },
    plug: new Group(), handPosition: () => new Vector3(), plugStart: 0,
  });
  expect(scene["movePlug"](10000)).toBe(false);
});
