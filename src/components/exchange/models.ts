import {
  BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry,
  ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3,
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

/** Where things sit along a plug, in radii from its origin. */
export const plugShape = { collar: 0.6, cordEnd: 1.62 };
/** The plug points into the page (-z). Its sleeve closes around the cord, so the two read as one piece. */
export function buildPlug(radius: number, cord = radius * 0.27) {
  const group = new Group(), turned = new Group();
  const tip = solid(new CylinderGeometry(radius * 0.3, radius * 0.3, radius * 1.3, 18), plastic("#dfe2e4", 0.16));
  tip.position.y = -radius * 1.15;
  const collar = solid(new CylinderGeometry(radius * 0.76, radius * 0.76, radius * 0.36, 28), plastic(palette.ink));
  collar.position.y = -radius * 0.42;
  const turn = (points: Array<[number, number]>) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), 28);
  const wide = Math.max(radius * 0.4, cord * 1.3);
  const grip = solid(turn([[0.5, -0.26], [0.57, -0.2], [0.6, -0.08], [0.6, 0.74], [0.56, 0.86], [0.48, 0.92]].map(([x, y]) => [x * radius, y * radius] as [number, number])
    .concat([[cord * 0.5, radius * 0.94]])), plastic(palette.yellow));
  const sleeve: Array<[number, number]> = [];
  for (let ring = 0; ring < 4; ring++) {
    const y = radius * (0.9 + ring * 0.2), r = wide + (cord * 1.16 - wide) * (ring / 3);
    sleeve.push([r * 0.93, y], [r, y + radius * 0.03], [r, y + radius * 0.13], [r * 0.93, y + radius * 0.16]);
  }
  sleeve.push([cord * 0.9, radius * 1.68]);
  turned.add(tip, collar, grip, solid(turn(sleeve), plastic(palette.ink, 0.5)));
  turned.rotation.x = Math.PI / 2;
  group.add(turned);
  return group;
}

type Paint = (x: number, y: number, edge: number) => Color;
/** Colours read off the original artwork, by its own pixel rows. */
function gradient(stops: Array<[number, string]>) {
  const colors = stops.map(([, color]) => new Color(color));
  return (y: number) => {
    let index = 0;
    while (index < stops.length - 2 && y > stops[index + 1][0]) index++;
    const share = (y - stops[index][0]) / (stops[index + 1][0] - stops[index][0]);
    return colors[index].clone().lerp(colors[index + 1], Math.min(1, Math.max(0, share)));
  };
}
const skinRow = gradient([[186, "#fcd52c"], [250, "#fbcc14"], [300, "#fcb014"], [350, "#fc8d1d"], [410, "#fc6a20"], [500, "#fc5516"], [640, "#fb4a18"], [800, "#fb4a1c"], [900, "#fb6030"]]);
const footRow = gradient([[925, "#fd9a02"], [958, "#fdc102"], [1000, "#fdd640"], [1040, "#fcc905"], [1076, "#faa601"]]);
const faceRow = gradient([[410, "#fce74c"], [520, "#fde043"], [700, "#fdd31c"], [806, "#ffc804"]]);
const glow = new Color("#ffc182"), rim = new Color("#f77a2c"), shade = new Color("#ee2a06"), shine = new Color("#fff3bf");
/** The mascot is drawn as if lit from inside: its outline is paler than its middle, most of all at the hem. */
const skin: Paint = (_x, y, edge) => {
  const hem = Math.min(1, Math.max(0, (y - 850) / 85));
  const color = skinRow(y).lerp(glow, Math.max(0.6 * Math.exp(-Math.pow((edge - 7) / 17, 2)), hem * hem * 0.72));
  return color.lerp(rim, 0.6 * Math.max(0, 1 - edge / 6));
};
/** 1 between two rows, fading out over 60 rows on either side. */
const within = (y: number, low: number, high: number) => Math.min(1, Math.max(0, Math.min(y - low, high - y) / 60 + 1));
/** Where an arm grows out of the body there is no outline, and the folder throws a warm shadow. */
const bodySkin: Paint = (x, y, edge) => skin(x, y, edge + 90 * (x < 627 ? within(y, 570, 700) : within(y, 400, 760)))
  .lerp(shade, 0.7 * within(y, 806, 812) * within(x, 440, 830) * (y > 800 ? Math.max(0, 1 - (y - 812) / 30) : 1));
const rightArmSkin: Paint = (x, y, edge) => skin(x, y, edge + (x < 846 + (y - 420) * 0.68 ? Math.max(0, 790 - y) * 0.5 : Math.max(0, 470 - y)));
const leftArmSkin: Paint = (x, y, edge) => skin(x, y - 85 * (1 - within(x, 340, 900)), edge + Math.max(0, x - 235) * (y > 540 ? 1 : 0));
/** Mostly its own colour, with only a little of the room's light, like the artwork. */
function glowing() {
  const material = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, specularIntensity: 0.4, envMapIntensity: 0.4, clearcoat: 0.08, clearcoatRoughness: 0.35 });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.84; diffuseColor.rgb *= 0.1;");
  };
  return material;
}
const picture = (x: number, y: number) => new Vector2(x - 627, 560 - y);

/** A soft cushion over an outline: flat in the middle, round at the rim. */
function cushion(points: Array<[number, number, number]>, middle: [number, number], depth: number, paint: Paint) {
  const shape = roundedPolygon(points.map(([x, y, r]) => { const spot = picture(x, y); return [spot.x, spot.y, r]; }));
  shape.curves.forEach((curve) => { curve.arcLengthDivisions = 20; });
  const around = 180, rings = 34, center = picture(...middle), outline = shape.getSpacedPoints(around).slice(0, around);
  const position: number[] = [], color: number[] = [], index: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const share = Math.sin((ring / rings) * Math.PI / 2);
    for (const point of outline) {
      const x = center.x + (point.x - center.x) * share, y = center.y + (point.y - center.y) * share;
      const edge = Math.min(...outline.map((other) => Math.hypot(other.x - x, other.y - y)));
      position.push(x, y, depth * (Math.sqrt(Math.max(0, 1 - Math.pow(share, 7))) - 1));
      const shade = paint(x + 627, 560 - y, edge);
      color.push(shade.r, shade.g, shade.b);
    }
    if (ring) for (let step = 0; step < around; step++) {
      const a = (ring - 1) * around + step, b = (ring - 1) * around + (step + 1) % around;
      index.push(a, b, b + around, a, b + around, a + around);
    }
  }
  return painted(position, color, index);
}
/** An arm: a tube with round ends in one skin, so no joint shows. */
function limb(points: Vector3[], radii: number[], paint: Paint) {
  const curve = new CatmullRomCurve3(points), along = 72, around = 28, length = curve.getLength();
  const position: number[] = [], color: number[] = [], index: number[] = [], front = new Vector3(0, 0, 1);
  const first = radii[0], last = radii[radii.length - 1];
  for (let step = 0; step <= along; step++) {
    const s = -first + (length + first + last) * (0.5 - Math.cos((step / along) * Math.PI) / 2);
    const u = Math.min(1, Math.max(0, s / length)), way = curve.getTangentAt(u), spot = curve.getPointAt(u);
    const past = s < 0 ? s : Math.max(0, s - length), at = u * (radii.length - 1), low = Math.min(radii.length - 2, Math.floor(at));
    const full = radii[low] + (radii[low + 1] - radii[low]) * (at - low);
    const radius = Math.sqrt(Math.max(0, full * full - past * past));
    spot.addScaledVector(way, past);
    const side = new Vector3().crossVectors(way, front).normalize(), up = new Vector3().crossVectors(side, way);
    for (let turn = 0; turn < around; turn++) {
      const angle = (turn / around) * Math.PI * 2, lateral = Math.cos(angle) * radius;
      const point = spot.clone().addScaledVector(side, lateral).addScaledVector(up, Math.sin(angle) * radius);
      position.push(point.x, point.y, point.z);
      const shade = paint(point.x + 627, 560 - point.y, full - Math.hypot(lateral, past));
      color.push(shade.r, shade.g, shade.b);
      if (step) {
        const a = (step - 1) * around + turn, b = (step - 1) * around + (turn + 1) % around;
        index.push(a, b, a + around, b, b + around, a + around);
      }
    }
  }
  return painted(position, color, index);
}
function painted(position: number[], color: number[], index: number[]) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
const at = (x: number, y: number, z = 0) => new Vector3(x - 627, 560 - y, z);

export type NaviModel = { group: Group; arm: Group; hand: Vector3; head: Group };
/** Picture row where Navi's feet end, and how tall the whole mascot is. */
export const naviFeet = 560 - 1078, naviTall = 896;
/** VNG's Navi, traced from its drawing: x and y are that picture's pixels. */
export function buildNavi(): NaviModel {
  const group = new Group(), head = new Group(), body = glowing();
  const torso = solid(cushion([[627, 162, 74], [796, 296, 190], [948, 462, 130], [930, 700, 110], [1008, 938, 58], [243, 938, 58], [316, 700, 110], [262, 508, 64], [458, 296, 190]],
    [627, 640], 120, bodySkin), body);
  for (const [left, right] of [[341, 626], [629, 912]]) {
    const inner = left < 500 ? 384 : 629, outer = left < 500 ? 626 : 870;
    const foot = solid(cushion([[inner, 905, 4], [outer, 905, 4], [outer, 966, 24], [right + 4, 976, 60], [right, 1080, 64], [left, 1080, 64], [left - 4, 976, 60], [inner, 966, 24]],
      [(left + right) / 2, 1015], 90, (x, y) => footRow(y).lerp(shine, 0.85 * Math.exp(-Math.pow((x - (left + right) / 2) / 62, 2) - Math.pow((y - 1004) / 17, 2)))), body);
    foot.position.z = -16;
    group.add(foot);
  }
  const right = solid(limb([at(806, 418, -100), at(922, 560, -58), at(1020, 705, -58), at(1100, 854, -58)], [56, 85, 87, 86], rightArmSkin), body);
  const pivot = at(330, 640, -80), arm = new Group();
  const raised = solid(limb([at(380, 648, -92), at(276, 648, -84), at(182, 606, -72), at(163, 520, -62), at(190, 442, -56)], [78, 80, 82, 85, 84], leftArmSkin), body);
  raised.position.sub(pivot);
  arm.position.copy(pivot);
  arm.add(raised);

  const folder = slab(roundedPolygon(([[386, 420, 42], [642, 404, 40], [664, 476, 22], [870, 474, 44], [870, 806, 46], [384, 802, 46]] as const)
    .map(([x, y, r]) => [x - 627, 560 - y, r])), 34, 10, 5);
  const shades = Array.from(folder.getAttribute("position").array).flatMap((value, index) => index % 3 === 1 ? faceRow(560 - value).toArray() : []);
  folder.setAttribute("color", new Float32BufferAttribute(shades, 3));
  const face = solid(folder, body);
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
  const mark = new Mesh(new PlaneGeometry(180, 30), new MeshBasicMaterial({ map: wordmark(), transparent: true, depthWrite: false }));
  mark.position.copy(at(776, 852, 3));
  group.add(torso, right, arm, head, mark);
  return { group, arm, hand: at(190, 442, 26), head };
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
/** The VNGGAMES lettering, traced from the artwork. */
function wordmark() {
  return draw(1440, 240, (context) => {
    context.translate(-90, -90);
    context.strokeStyle = "#ffffff";
    context.lineWidth = 37;
    context.stroke(new Path2D(`M122 105V300C200 300 238 260 238 190V105 M296 318V124H370Q408 124 408 165V318
      M593 124H510Q467 124 467 168V255Q467 300 510 300H545Q585 300 585 260V210H516 M769 124H686Q643 124 643 168V255Q643 300 686 300H721Q759 300 759 260V210H690
      M814 318V185Q814 124 872 124T929 185V318 M814 240H929 M989 318V170Q989 124 1035 124T1086 170V318 M1086 170Q1086 124 1134 124T1182 170V318
      M1366 124H1290Q1238 124 1238 175V245Q1238 300 1290 300H1450Q1495 300 1495 255T1450 210H1425Q1385 210 1385 167T1425 124H1511 M1238 210H1352`));
  });
}
export function buildShadow() {
  const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: softDot("#3b2a22"), transparent: true, opacity: 0.34, depthWrite: false }));
  mesh.renderOrder = -1;
  return mesh;
}

export type PhoneModel = { group: Group; handset: Group; port: Vector3; portWay: Vector3 };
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
  // The page's long cable ends here, in a socket on the phone's right side.
  const port = new Vector3(190, 34, -34), portWay = new Vector3(0.66, 1, 0.12).normalize();
  const socket = solid(new TorusGeometry(27, 9, 14, 32), plastic(palette.ink, 0.3)), mouth = new Mesh(new CircleGeometry(25, 28), ink);
  for (const part of [socket, mouth]) {
    part.position.copy(port);
    part.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), portWay);
  }
  group.add(handset, socket, mouth);
  return { group, handset, port, portWay };
}
export const cordMaterial = () => new MeshStandardMaterial({ color: palette.yellow, roughness: 0.36 });
