import {
  BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry,
  ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector3,
  type Material,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const palette = { orange: "#f05a22", yellow: "#ffcc04", ink: "#202124", cream: "#fff6e6" };
const plastic = (color: string, roughness = 0.34) =>
  new MeshPhysicalMaterial({ color, roughness, clearcoat: 0.5, clearcoatRoughness: 0.24 });

function solid(geometry: BufferGeometry, material: Material, cast = true) {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}
function roundedRect(width: number, height: number, radius: number) {
  const x = width / 2, y = height / 2, r = Math.min(radius, x, y), shape = new Shape();
  shape.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false)
    .lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false)
    .lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false)
    .lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}
/** Corners given as [x, y, radius]. */
function roundedPolygon(points: Array<[number, number, number]>) {
  const shape = new Shape();
  points.forEach(([x, y, r], index) => {
    const before = points[(index + points.length - 1) % points.length], after = points[(index + 1) % points.length];
    const toward = ([tx, ty]: number[]) => {
      const length = Math.hypot(tx - x, ty - y), step = Math.min(r, length * 0.48) / length;
      return [x + (tx - x) * step, y + (ty - y) * step] as const;
    };
    const start = toward(before), end = toward(after);
    if (index) shape.lineTo(...start); else shape.moveTo(...start);
    shape.quadraticCurveTo(x, y, ...end);
  });
  shape.closePath();
  return shape;
}
/** Front face ends up at z = 0; the body goes back into the page. */
function slab(shape: Shape, depth: number, bevel: number, steps = 6) {
  const geometry = new ExtrudeGeometry(shape, {
    depth: Math.max(1, depth - bevel * 2), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: steps, curveSegments: 14, bevelOffset: -bevel,
  });
  geometry.translate(0, 0, -depth + bevel);
  return toCreasedNormals(geometry, 0.75);
}

export type JackModel = { x: number; y: number; ring: Mesh; rest: number };
export type BoardModel = { group: Group; jacks: JackModel[]; hole: Vector3; radius: number; strip: number };

/** Everything is in CSS pixels, so the page's own text can sit on the front face. */
export function buildBoard(width: number, height: number, count: number): BoardModel {
  const group = new Group(), corner = Math.min(44, width * 0.06), depth = Math.min(84, width * 0.13);
  const shell = plastic(palette.orange);
  group.add(solid(slab(roundedRect(width, height, corner), depth, Math.min(16, width * 0.03)), shell));
  const gap = Math.max(8, Math.min(16, width * 0.02));
  const strip = Math.max(104, Math.min(200, width * 0.17)), radius = Math.max(15, Math.min(36, width * 0.031));
  const top = height / 2 - gap - strip / 2;
  const plate = solid(slab(roundedRect(width - gap * 2, strip, corner - gap), 10, 3, 3), plastic(palette.cream, 0.5), false);
  plate.position.set(0, top, 5);
  group.add(plate);
  const jackY = top - strip * 0.14, ink = plastic(palette.ink, 0.3);
  const dark = new MeshBasicMaterial({ color: "#0c0c0d" });
  const jacks = Array.from({ length: count }, (_, index) => {
    const x = ((index + 0.5) / count - 0.5) * (width - gap * 2);
    const ring = solid(new TorusGeometry(radius * 0.86, radius * 0.3, 14, 36), ink.clone());
    ring.position.set(x, jackY, 7);
    const socket = new Mesh(new CircleGeometry(radius * 0.8, 32), dark);
    socket.position.set(x, jackY, 6);
    group.add(ring, socket);
    return { x, y: jackY, ring, rest: 7 };
  });
  // Between two sockets, so a hanging cord never covers a label.
  const hole = new Vector3(count % 2 ? (0.5 / count) * (width - gap * 2) : 0, top - strip / 2 + radius * 0.75, 6);
  const grommet = solid(new TorusGeometry(radius * 0.42, radius * 0.17, 10, 24), ink);
  grommet.position.copy(hole);
  group.add(grommet);
  // Carry handle and rubber feet give the slab a real object's outline.
  const span = Math.min(230, width * 0.2), rise = Math.min(46, width * 0.042);
  const left = -width / 2 + corner + span * 0.7;
  const handle = new CatmullRomCurve3([[-0.5, -0.4], [-0.47, 0.55], [-0.36, 1], [0, 1.05], [0.36, 1], [0.47, 0.55], [0.5, -0.4]]
    .map(([x, y]) => new Vector3(left + x * span, height / 2 + y * rise, -depth / 2)));
  group.add(solid(new TubeGeometry(handle, 40, Math.max(5, rise * 0.22), 12), ink));
  for (const side of [-1, 1]) {
    const foot = solid(new CylinderGeometry(corner * 0.62, corner * 0.5, 16, 24), ink);
    foot.position.set(side * (width / 2 - corner * 1.7), -height / 2 - 6, -depth / 2);
    group.add(foot);
  }
  return { group, jacks, hole, radius, strip };
}

/** The plug points into the page (-z); its cord leaves toward the viewer and down. */
export function buildPlug(radius: number) {
  const group = new Group(), turned = new Group();
  const tip = solid(new CylinderGeometry(radius * 0.3, radius * 0.3, radius * 1.3, 18), plastic("#f3f3f0", 0.2));
  tip.position.y = -radius * 1.15;
  const collar = solid(new CylinderGeometry(radius * 0.72, radius * 0.72, radius * 0.36, 28), plastic(palette.ink));
  collar.position.y = -radius * 0.42;
  const grip = solid(new CapsuleGeometry(radius * 0.58, radius * 0.9, 8, 26), plastic(palette.yellow));
  grip.position.y = radius * 0.42;
  turned.add(tip, collar, grip);
  turned.rotation.x = Math.PI / 2;
  group.add(turned);
  return group;
}

const skin = [[180, "#ffc014"], [330, "#fb9f1c"], [500, "#f96a28"], [720, "#fb5726"], [940, "#ff8f63"]] as const;
/** Mascot colours follow the original drawing from its yellow tip down to its hem. */
function paintSkin(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position"), colors: number[] = [], color = new Color(), next = new Color();
  for (let index = 0; index < position.count; index++) {
    const y = 560 - position.getY(index);
    let stop = 0;
    while (stop < skin.length - 2 && y > skin[stop + 1][0]) stop++;
    const amount = Math.min(1, Math.max(0, (y - skin[stop][0]) / (skin[stop + 1][0] - skin[stop][0])));
    color.set(skin[stop][1]).lerp(next.set(skin[stop + 1][1]), amount);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}
const at = (x: number, y: number, z = 0) => new Vector3(x - 627, 560 - y, z);

export type NaviModel = { group: Group; arm: Group; hand: Vector3; head: Group };
/** VNG's Navi, traced from its drawing: x and y are that picture's pixels. */
export function buildNavi(): NaviModel {
  const group = new Group(), head = new Group();
  const body = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const polygon = (points: Array<[number, number, number]>) =>
    roundedPolygon(points.map(([x, y, r]) => [x - 627, 560 - y, r]));
  const torso = solid(paintSkin(slab(polygon([[632, 118, 170], [1030, 948, 90], [222, 948, 90]]), 230, 70, 10)), body);
  const shoulders = solid(paintSkin(slab(polygon([[632, 128, 165], [1010, 560, 130], [900, 720, 140], [360, 720, 140], [246, 580, 130]]), 210, 70, 10)), body);
  shoulders.position.z = -6;
  const limb = (points: Vector3[], radius: number) => {
    const curve = new CatmullRomCurve3(points), part = new Group();
    part.add(solid(paintSkin(new TubeGeometry(curve, 32, radius, 20)), body));
    for (const end of [points[0], points[points.length - 1]]) {
      const cap = new SphereGeometry(radius, 24, 18);
      cap.translate(end.x, end.y, end.z);
      part.add(solid(paintSkin(cap), body));
    }
    return part;
  };
  const right = limb([at(905, 480, -60), at(1010, 660, -30), at(1105, 850, -10)], 76);
  const pivot = at(330, 610, -50), arm = new Group();
  const raised = limb([at(350, 610, -60), at(215, 625, -30), at(168, 540, 0), at(195, 435, 16)], 80);
  raised.position.sub(pivot);
  arm.position.copy(pivot);
  arm.add(raised);

  const face = solid(slab(polygon([[386, 420, 42], [642, 404, 40], [664, 476, 22], [870, 474, 44], [870, 806, 46], [384, 802, 46]]), 34, 10, 5), plastic("#ffdc2b", 0.4));
  face.position.z = 26;
  const flat = (color: string) => new MeshBasicMaterial({ color });
  const ink = plastic("#2a2628", 0.3);
  const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number, turn = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(at(x, y, z));
    mesh.rotation.z = turn;
    head.add(mesh);
    return mesh;
  };
  const mouth = new Shape();
  mouth.moveTo(520 - 627, 560 - 650).quadraticCurveTo(522 - 627, 560 - 628, 548 - 627, 560 - 627)
    .quadraticCurveTo(640 - 627, 560 - 622, 716 - 627, 560 - 613).quadraticCurveTo(742 - 627, 560 - 612, 741 - 627, 560 - 640)
    .bezierCurveTo(740 - 627, 560 - 712, 698 - 627, 560 - 768, 630 - 627, 560 - 767)
    .bezierCurveTo(566 - 627, 560 - 766, 520 - 627, 560 - 716, 520 - 627, 560 - 650);
  const lips = new Mesh(new ShapeGeometry(mouth, 24), flat("#6b0a08"));
  lips.position.z = 29;
  const tongue = new Shape();
  tongue.moveTo(556 - 627, 560 - 728).bezierCurveTo(600 - 627, 560 - 676, 690 - 627, 560 - 680, 727 - 627, 560 - 712)
    .bezierCurveTo(704 - 627, 560 - 752, 668 - 627, 560 - 767, 630 - 627, 560 - 767).bezierCurveTo(600 - 627, 560 - 767, 574 - 627, 560 - 752, 556 - 627, 560 - 728);
  const tongueMesh = new Mesh(new ShapeGeometry(tongue, 24), flat("#f8792a"));
  tongueMesh.position.z = 30;
  head.add(face, lips, tongueMesh);
  const eye = add(new SphereGeometry(1, 24, 18), ink, 595, 579, 28);
  eye.scale.set(20, 28, 9);
  add(new CircleGeometry(5, 16), flat("#ffffff"), 601, 568, 38);
  const bar = (length: number) => new CapsuleGeometry(8, length, 6, 14);
  add(bar(30), ink, 592, 524, 30, 1.13);
  add(bar(30), ink, 670, 532, 30, -1.0);
  add(bar(34), ink, 677, 565, 30, -0.95);
  add(bar(34), ink, 680, 585, 30, 1.42);
  for (const [x, y] of [[485, 602], [779, 602]]) {
    const blush = add(new CircleGeometry(1, 28), new MeshBasicMaterial({ map: softDot("#ff7a1c"), transparent: true, depthWrite: false }), x, y, 28);
    blush.scale.set(56, 36, 1);
  }
  const mark = new Mesh(new PlaneGeometry(190, 40), new MeshBasicMaterial({ map: wordmark(), transparent: true, depthWrite: false }));
  mark.position.copy(at(776, 850, 4));
  group.add(shoulders, torso, right, arm, head, mark);
  return { group, arm, hand: at(195, 435, 60), head };
}

function draw(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) paint(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
export function softDot(color: string) {
  return draw(128, 128, (context) => {
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(0.45, `${color}aa`);
    gradient.addColorStop(1, `${color}00`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  });
}
function wordmark() {
  return draw(380, 80, (context) => {
    context.fillStyle = "#ffffff";
    context.font = "800 62px Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("VNGGAMES", 190, 42, 370);
  });
}
export function buildShadow() {
  const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: softDot("#3b2a22"), transparent: true, opacity: 0.34, depthWrite: false }));
  mesh.renderOrder = -1;
  return mesh;
}

export type PhoneModel = { group: Group; handset: Group };
/** A desk telephone about 420 units wide. */
export function buildPhone(): PhoneModel {
  const group = new Group(), handset = new Group();
  const base = solid(slab(roundedPolygon([[-150, 92, 50], [150, 92, 50], [206, -120, 60], [-206, -120, 60]]), 150, 34, 10), plastic(palette.orange));
  const dial = solid(new CylinderGeometry(84, 90, 20, 48), plastic(palette.cream, 0.45));
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0, -26, 8);
  const hub = solid(new CylinderGeometry(30, 32, 12, 32), plastic(palette.yellow));
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, -26, 22);
  group.add(base, dial, hub);
  const hole = new CircleGeometry(12, 20), ink = new MeshBasicMaterial({ color: palette.ink });
  for (let index = 0; index < 10; index++) {
    const angle = 0.9 + index * 0.54, dot = new Mesh(hole, ink);
    dot.position.set(Math.cos(angle) * 58, -26 + Math.sin(angle) * 58, 18.5);
    group.add(dot);
  }
  for (const side of [-1, 1]) {
    const cradle = solid(new CylinderGeometry(18, 22, 44, 20), plastic(palette.ink));
    cradle.position.set(side * 74, 106, -60);
    group.add(cradle);
  }
  const yellow = plastic(palette.yellow);
  const grip = new CatmullRomCurve3([new Vector3(-150, -4, 0), new Vector3(-104, 30, 0), new Vector3(0, 42, 0), new Vector3(104, 30, 0), new Vector3(150, -4, 0)]);
  handset.add(solid(new TubeGeometry(grip, 40, 25, 18), yellow));
  for (const side of [-1, 1]) {
    const cup = solid(new CylinderGeometry(38, 54, 48, 32), yellow);
    cup.position.set(side * 158, -20, 0);
    const pad = solid(new CylinderGeometry(50, 46, 14, 32), plastic(palette.ink, 0.5));
    pad.position.set(side * 158, -48, 0);
    handset.add(cup, pad);
  }
  handset.position.set(0, 142, -56);
  group.add(handset);
  return { group, handset };
}
export const cordMaterial = () => new MeshStandardMaterial({ color: palette.yellow, roughness: 0.36 });
