import {
  CatmullRomCurve3, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, NoToneMapping,
  type Material, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, TubeGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  buildBoard, buildNavi, buildPhone, buildPlug, buildShadow, cordMaterial, naviFeet, naviTall, palette, plugShape,
  type BoardModel, type NaviModel, type PhoneModel,
} from "./models";
import { exchangeStore, lines, plugDrag, type Line } from "./store";

const fov = 24, cordPoints = 26, dockMs = 720, plugMs = 620;
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
type Rect = { x: number; y: number; width: number; height: number };

// Board and plug meshes own their geometry. Several sockets share one material.
function removeModel(group: Group) {
  group.removeFromParent();
  const materials = new Set<Material>();
  group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material])
      materials.add(material);
  });
  materials.forEach((material) => material.dispose());
}

/** One canvas for the whole site. It scrolls with the page and is drawn again only when something moved. */
export class ExchangeScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(fov, 1, 10, 12000);
  private sun = new DirectionalLight("#fff6ec", 1.7);
  private desk = new Group();
  private navi: NaviModel = buildNavi();
  private shadow = buildShadow();
  private board?: BoardModel;
  private size = "";
  private plug = new Group();
  private cord = new Mesh(undefined, cordMaterial());
  private cable = new Mesh(undefined, cordMaterial());
  private cableCurve?: CatmullRomCurve3;
  private cableHead = buildPlug(24, 11);
  private cableLength = 0;
  private phone?: PhoneModel;
  private phoneAnchor: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private from?: Rect;
  private shown?: Rect;
  private dockStart = 0;
  private points: Vector3[] = [];
  private before: Vector3[] = [];
  private line: Line | null = null;
  private plugFrom = new Vector3();
  private plugStart = -1e6;
  private drag?: { x: number; y: number };
  private pointer = { x: 0, y: 0 };
  private lean = { x: 0, y: 0 };
  private width = 0;
  private height = 0;
  private top = 0;
  private furthest = 0;
  private drawn = 0;
  private rung = 0;
  private frame = 0;
  private last = 0;
  private settled = 0;
  private stop: Array<() => void> = [];
  private pathKey = "";

  constructor(private canvas: HTMLCanvasElement, private still: boolean) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    const room = new PMREMGenerator(this.renderer);
    this.scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    room.dispose();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 1.2;
    this.sun.shadow.radius = 5;
    this.cord.castShadow = true;
    this.cord.frustumCulled = this.cable.frustumCulled = false;
    this.cable.visible = this.cableHead.visible = false;
    this.scene.add(new HemisphereLight("#ffffff", "#f3d3c2", 1.1), this.sun, this.sun.target, this.shadow, this.desk, this.cable, this.cableHead);
    this.desk.add(this.navi.group, this.plug, this.cord);

    const listen = <K extends keyof WindowEventMap>(name: K, action: (event: WindowEventMap[K]) => void) => {
      window.addEventListener(name, action, { passive: true });
      this.stop.push(() => window.removeEventListener(name, action));
    };
    listen("scroll", () => this.wake());
    listen("resize", () => this.wake());
    listen("pointermove", (event) => {
      if (event.pointerType !== "mouse" || this.still) return;
      this.pointer = { x: event.clientX / window.innerWidth - 0.5, y: event.clientY / window.innerHeight - 0.5 };
      this.wake();
    });
    const visible = () => { if (!document.hidden) this.wake(); };
    document.addEventListener("visibilitychange", visible);
    this.stop.push(() => document.removeEventListener("visibilitychange", visible));
    const observer = new ResizeObserver(() => this.wake());
    observer.observe(document.body);
    this.stop.push(() => observer.disconnect());
    this.stop.push(exchangeStore.subscribe(() => this.route(exchangeStore.get().line)));
    this.line = exchangeStore.get().line;
    plugDrag.current = {
      move: (x, y) => { this.drag = { x, y }; this.wake(); },
      drop: () => {
        this.drag = undefined;
        this.plugFrom.copy(this.plug.position);
        this.plugStart = performance.now();
        this.wake();
      },
    };
    this.wake();
  }

  /** Called after a page change: look for the anchors of the new page. */
  refresh() {
    this.anchor = null;
    this.phoneAnchor = null;
    this.pathKey = "";
    this.furthest = this.drawn = this.rung = 0;
    this.wake();
  }

  private route(line: Line | null) {
    if (line === this.line) return;
    this.line = line;
    this.plugFrom.copy(this.plug.position);
    this.plugStart = performance.now();
    this.wake();
  }

  private wake() {
    this.settled = 0;
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private measure() {
    const width = document.documentElement.clientWidth, view = window.innerHeight;
    const height = Math.round(view * 1.24), limit = window.innerWidth < 760 ? 1.5 : 2;
    if (width !== this.width || Math.abs(height - this.height) > 90) {
      this.width = width;
      this.height = height;
      this.renderer.setPixelRatio(Math.min(limit, window.devicePixelRatio || 1));
      this.renderer.setSize(width, height, false);
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
      const distance = height / 2 / Math.tan((fov / 2) * (Math.PI / 180));
      this.camera.aspect = width / height;
      // The eye sits above the page centre while the picture is shifted back (a lens shift). Everything at
      // z = 0 still lands on its CSS pixel, but the tops of the board, Navi and the plug come into view.
      const lift = distance * 0.3;
      this.camera.position.set(0, lift, distance);
      this.camera.setViewOffset(width, height, 0, lift, width, height);
      this.camera.near = distance * 0.4;
      this.camera.far = distance * 2;
      this.camera.updateProjectionMatrix();
      this.sun.position.set(-width * 0.22, height * 0.75, distance * 0.62);
      const reach = this.sun.shadow.camera, half = Math.max(width, height) * 0.62;
      reach.left = reach.bottom = -half;
      reach.right = reach.top = half;
      reach.near = 10;
      reach.far = distance * 2;
      reach.updateProjectionMatrix();
    }
    const page = Math.max(document.documentElement.scrollHeight, view);
    this.top = between(window.scrollY - (height - view) / 2, 0, Math.max(0, page - height));
    this.canvas.style.transform = `translate3d(0,${this.top}px,0)`;
  }
  private rect(element: HTMLElement): Rect {
    // offset* ignores running CSS transforms, so an entrance animation never drags the board along.
    let x = 0, y = 0, node: HTMLElement | null = element;
    while (node) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent as HTMLElement | null; }
    const sticky = element.closest<HTMLElement>("[data-exchange-sticky]");
    if (sticky) {
      const box = element.getBoundingClientRect();
      return { x: box.left + window.scrollX, y: box.top + window.scrollY, width: element.offsetWidth, height: element.offsetHeight };
    }
    return { x, y, width: element.offsetWidth, height: element.offsetHeight };
  }
  private toScene(x: number, y: number) {
    return [x - this.width / 2, this.height / 2 - (y - this.top)] as const;
  }

  private placeBoard(now: number) {
    if (!this.anchor?.isConnected) {
      const next = document.querySelector<HTMLElement>('[data-exchange="board"]');
      if (next && this.shown) { this.from = this.shown; this.dockStart = this.still ? -1e6 : now; }
      this.anchor = next;
    }
    this.desk.visible = this.shadow.visible = !!this.anchor && this.anchor.offsetWidth > 0;
    if (!this.anchor || !this.desk.visible) return false;
    const target = this.rect(this.anchor), count = Number(this.anchor.dataset.jacks) || lines.length;
    const size = `${Math.round(target.width)}x${Math.round(target.height)}x${count}`;
    if (size !== this.size) {
      this.size = size;
      if (this.board) removeModel(this.board.group);
      this.board = buildBoard(target.width, target.height, count);
      this.desk.add(this.board.group);
      const plug = buildPlug(this.board.radius);
      removeModel(this.plug);
      this.plug = plug;
      this.desk.add(plug);
      this.points = [];
      this.plugStart = -1e6;
    }
    const share = this.from ? ease((now - this.dockStart) / dockMs) : 1;
    const old = this.from ?? target;
    const mix = (key: keyof Rect) => old[key] + (target[key] - old[key]) * share;
    const now_ = { x: mix("x"), y: mix("y"), width: mix("width"), height: mix("height") };
    this.shown = share === 1 ? target : now_;
    if (share === 1) this.from = undefined;
    // The labels are page text and already sit at the new place: show them when the board gets there.
    document.documentElement.toggleAttribute("data-exchange-moving", share < 0.93);
    const [x, y] = this.toScene(now_.x + now_.width / 2, now_.y + now_.height / 2);
    this.desk.position.set(x, y, 0);
    this.desk.scale.setScalar(now_.width / target.width);
    this.desk.rotation.set(this.lean.y * 0.05, this.lean.x * 0.055, 0);
    this.shadow.position.set(x, y - now_.height / 2 - 14, -60);
    this.shadow.scale.set(now_.width * 1.16, Math.min(110, now_.width * 0.12), 1);
    // Navi stands on the box, feet and all.
    const scale = between(target.width * 0.274, 104, 352) / naviTall;
    this.navi.group.scale.setScalar(scale);
    this.navi.group.position.set(target.width * 0.19, target.height / 2 - naviFeet * scale, -Math.min(84, target.width * 0.13) * 0.5);
    this.navi.group.rotation.set(this.lean.y * 0.12, this.lean.x * 0.42, -this.lean.x * 0.06);
    return share < 1;
  }

  private jack(line: Line) {
    const model = this.board!.jacks[lines.indexOf(line)];
    // The collar sits against the socket ring.
    return new Vector3(model.x, model.y, 7 + this.board!.radius * (plugShape.collar + 0.25));
  }
  private handPosition() {
    const hand = this.navi.hand.clone().sub(this.navi.arm.position).applyEuler(this.navi.arm.rotation).add(this.navi.arm.position);
    this.navi.group.updateMatrix();
    return hand.applyMatrix4(this.navi.group.matrix).add(new Vector3(0, -this.board!.radius * 0.1, this.board!.radius * 0.5));
  }

  private movePlug(now: number) {
    const board = this.board!, r = board.radius, time = this.still ? 1.5 : (now - this.plugStart) / plugMs;
    // Navi reaches down to plug in, then waves the free arm back up.
    const swing = this.line && !this.drag ? 0.16 + 0.95 * Math.sin(Math.PI * between(time * 0.8, 0, 1)) : 0;
    this.navi.arm.rotation.z += (swing - this.navi.arm.rotation.z) * (this.still ? 1 : 0.24);
    this.navi.head.position.y += ((this.line ? 9 : 0) - this.navi.head.position.y) * (this.still ? 1 : 0.2);
    if (this.line && !board.jacks[lines.indexOf(this.line)]) this.line = null;
    const goal = this.line ? this.jack(this.line) : this.handPosition();
    const tilt = new Quaternion(), rest = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1.3);
    if (this.drag) {
      const [x, y] = this.toScene(this.drag.x, this.drag.y);
      const point = this.desk.worldToLocal(new Vector3(x, y, 60));
      this.plug.position.lerp(point, 0.55);
      this.plug.quaternion.slerp(tilt, 0.2);
      return true;
    }
    if (time >= 1) {
      this.plug.position.copy(goal);
      this.plug.quaternion.copy(this.line ? tilt : rest);
    } else {
      const share = ease(time), lift = Math.sin(Math.PI * between(time * 1.15, 0, 1));
      this.plug.position.lerpVectors(this.plugFrom, goal, Math.min(1, share * 1.04));
      this.plug.position.z += lift * r * 4.2;
      this.plug.quaternion.slerp(this.line ? tilt : rest, 0.3);
    }
    board.jacks.forEach((item, index) => {
      const on = lines[index] === this.line && time > 0.72, ring = item.ring.material as MeshPhysicalMaterial;
      ring.color.lerp(new Color(on ? palette.yellow : palette.ink), this.still ? 1 : 0.24);
      item.ring.scale.setScalar(item.ring.scale.x + ((on ? 1.1 : 1) - item.ring.scale.x) * (this.still ? 1 : 0.24));
    });
    return time < 1.5;
  }

  /** A rope: free points fall, keep their spacing and may not pass through the board. */
  private moveCord() {
    const board = this.board!, r = board.radius, thick = Math.max(4, r * 0.27);
    // The cord ends inside the plug's sleeve and leaves along the plug's own line, so it never hangs beside it.
    const end = new Vector3(0, 0, r * plugShape.cordEnd).applyQuaternion(this.plug.quaternion).add(this.plug.position);
    const way = new Vector3(0, 0, 1).applyQuaternion(this.plug.quaternion);
    // Like on a real exchange, a weight keeps the cord short: it is only a little longer than its reach.
    const start = board.hole, length = start.distanceTo(end) * 1.015 + r * 0.5 * Math.max(0, way.z);
    if (!this.points.length) {
      this.points = Array.from({ length: cordPoints }, (_, index) => {
        const t = index / (cordPoints - 1), point = start.clone().lerp(end, t);
        point.y -= Math.sin(Math.PI * t) * length * 0.25;
        return point;
      });
      this.before = this.points.map((point) => point.clone());
      for (let count = 0; count < 160; count++) this.stepCord(start, end, way, length, thick);
    }
    let speed = 0;
    for (let count = 0; count < 3; count++) speed = this.stepCord(start, end, way, length, thick);
    this.cord.geometry.dispose();
    this.cord.geometry = new TubeGeometry(new CatmullRomCurve3(this.points), 84, thick, 10);
    return speed > 0.12;
  }
  private stepCord(start: Vector3, end: Vector3, way: Vector3, length: number, thick: number) {
    const space = length / (cordPoints - 1), top = Number(this.size.split("x")[1]) / 2;
    const lip = start.y - this.board!.radius * 0.75 + thick + 3;
    let speed = 0;
    this.points.forEach((point, index) => {
      const old = this.before[index], step = point.clone().sub(old).multiplyScalar(0.9);
      old.copy(point);
      point.add(step);
      point.y -= 0.34;
      speed = Math.max(speed, step.length());
    });
    for (let pass = 0; pass < 9; pass++) {
      this.points[0].copy(start);
      this.points[1].copy(start).setZ(start.z + space * 0.9);
      this.points[cordPoints - 1].copy(end);
      this.points[cordPoints - 2].copy(end).addScaledVector(way, space * 0.95);
      for (let index = 1; index < cordPoints; index++) {
        const a = this.points[index - 1], b = this.points[index], gap = b.clone().sub(a);
        const distance = gap.length() || 1, push = ((distance - space) / distance) * 0.5;
        gap.multiplyScalar(push);
        a.add(gap);
        b.sub(gap);
      }
      // A thick cord does not fold: neighbours two apart keep their distance.
      for (let index = 2; index < cordPoints; index++) {
        const a = this.points[index - 2], b = this.points[index], gap = b.clone().sub(a), distance = gap.length() || 1;
        if (distance > space * 1.8) continue;
        gap.multiplyScalar(((distance - space * 1.8) / distance) * 0.4);
        a.add(gap);
        b.sub(gap);
      }
      // It rests on the lip under the sockets instead of slipping behind the question card.
      for (const point of this.points) point.y = Math.max(point.y, lip + point.z * 0.3);
      for (const point of this.points) if (point.y < top + thick && point.z < thick + 6) point.z = thick + 6;
    }
    this.points[0].copy(start);
    this.points[cordPoints - 1].copy(end);
    this.points[cordPoints - 2].copy(end).addScaledVector(way, space * 0.95);
    return speed;
  }

  /** The long cable follows the page's own cards and only ever grows. */
  private drawCable() {
    const marks = [...document.querySelectorAll<HTMLElement>("[data-cable]")];
    this.cable.visible = marks.length > 2;
    this.cableHead.visible = this.cable.visible;
    if (!this.cable.visible) return false;
    const path = marks.map((mark) => {
      const box = this.rect(mark);
      return new Vector3(box.x + box.width / 2 - this.width / 2, -(box.y + box.height / 2), 0);
    });
    const key = path.map((point) => `${Math.round(point.x)},${Math.round(point.y)}`).join(";"), thick = between(this.width * 0.0125, 8, 17);
    const plugSize = (24 * thick) / 11;
    if (key !== this.pathKey) {
      this.pathKey = key;
      this.phoneAnchor ??= document.querySelector<HTMLElement>('[data-exchange="phone"]');
      if (this.phoneAnchor) {
        // The last mark is the phone's own socket: stop where the seated plug's sleeve begins.
        const { spot, way } = this.phonePort(this.phoneAnchor), seated = plugSize * (plugShape.collar + 0.2 + plugShape.cordEnd);
        path.splice(-1, 1, spot.clone().addScaledVector(way, seated + plugSize * 1.6), spot.clone().addScaledVector(way, seated));
      }
      this.cableCurve = new CatmullRomCurve3(path, false, "centripetal");
      this.cableLength = Math.min(900, Math.round(this.cableCurve.getLength() / 9));
      this.cable.geometry.dispose();
      this.cable.geometry = new TubeGeometry(this.cableCurve, this.cableLength, thick, 14);
    }
    const curve = this.cableCurve!, first = path[0].y, final = path[path.length - 1].y;
    const reached = window.scrollY + window.innerHeight * 0.64;
    this.furthest = Math.max(this.furthest, between((-reached - first) / (final - first), 0, 1));
    if (window.scrollY + window.innerHeight > document.documentElement.scrollHeight - 40) this.furthest = 1;
    this.drawn = this.still ? 1 : this.drawn + (this.furthest - this.drawn) * 0.11;
    if (this.furthest - this.drawn < 0.0006) this.drawn = this.furthest;
    const share = Math.max(0.0001, this.drawn), offset = this.height / 2 + this.top;
    this.cable.geometry.setDrawRange(0, Math.floor(share * this.cableLength) * 14 * 6);
    this.cable.position.set(0, offset, -40);
    const reach = Math.floor(share * this.cableLength) / this.cableLength, head = curve.getPointAt(reach), way = curve.getTangentAt(reach);
    this.cableHead.position.set(head.x, head.y + offset, head.z - 40).addScaledVector(way, plugSize * plugShape.cordEnd);
    this.cableHead.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), way);
    this.cableHead.scale.setScalar(thick / 11);
    this.cableHead.visible = this.furthest > 0;
    return this.drawn !== this.furthest;
  }

  /** The phone's socket in the long cable's own space. */
  private phonePort(anchor: HTMLElement) {
    this.phone ??= this.addPhone();
    const box = this.rect(anchor), { group, port, portWay } = this.phone, turn = new Quaternion().setFromEuler(group.rotation);
    const spot = port.clone().multiplyScalar(box.width / 440).applyQuaternion(turn);
    spot.add(new Vector3(box.x + box.width / 2 - this.width / 2, -(box.y + box.height / 2) - box.height * 0.08, 40));
    return { spot, way: portWay.clone().applyQuaternion(turn) };
  }
  private addPhone() {
    const phone = buildPhone();
    // It holds still: a cable is plugged into it.
    phone.group.rotation.set(0.24, -0.18, 0);
    this.scene.add(phone.group);
    return phone;
  }

  private placePhone(now: number) {
    if (!this.phoneAnchor?.isConnected) this.phoneAnchor = document.querySelector<HTMLElement>('[data-exchange="phone"]');
    if (!this.phoneAnchor) { if (this.phone) this.phone.group.visible = false; return false; }
    const box = this.rect(this.phoneAnchor), [x, y] = this.toScene(box.x + box.width / 2, box.y + box.height / 2);
    if (Math.abs(y) > this.height * 0.5 + box.height) { if (this.phone) this.phone.group.visible = false; return false; }
    this.phone ??= this.addPhone();
    const { group, handset } = this.phone;
    group.visible = true;
    group.position.set(x, y - box.height * 0.08, 0);
    group.scale.setScalar(box.width / 440);
    if (this.drawn >= 0.97 && !this.rung) this.rung = now;
    const time = this.still ? 1 : this.rung ? (now - this.rung) / 1150 : 0;
    const hop = time < 1 ? Math.abs(Math.sin(time * Math.PI * 3)) * (1 - time) * 74 : 0;
    const raised = this.rung || this.still ? ease(time) : 0;
    handset.position.y = 142 + hop + raised * 20;
    handset.rotation.z = (time < 1 ? Math.sin(time * Math.PI * 9) * (1 - time) * 0.16 : 0) + raised * 0.2;
    return this.rung > 0 && time < 1;
  }

  private tick = (now: number) => {
    this.frame = 0;
    if (document.hidden) return;
    this.measure();
    const eased = (key: "x" | "y") => {
      const gap = this.pointer[key] - this.lean[key];
      this.lean[key] += gap * 0.09;
      return Math.abs(gap) > 0.002;
    };
    let busy = [eased("x"), eased("y")].some(Boolean);
    busy = this.placeBoard(now) || busy;
    if (this.desk.visible && this.board) {
      this.scene.updateMatrixWorld();
      busy = this.movePlug(now) || busy;
      this.desk.updateMatrixWorld(true);
      busy = this.moveCord() || busy;
      this.reportPlug();
    }
    busy = this.drawCable() || busy;
    busy = this.placePhone(now) || busy;
    this.renderer.render(this.scene, this.camera);
    this.last = now;
    if (!exchangeStore.get().ready) exchangeStore.set({ ready: true });
    // Two quiet frames in a row end the loop until something changes.
    this.settled = busy ? 0 : this.settled + 1;
    if (this.settled < 3 && !this.frame) this.frame = requestAnimationFrame(this.tick);
  };
  /** Keeps the invisible grab handle on top of the drawn plug. */
  private reportPlug() {
    const handle = document.querySelector<HTMLElement>("[data-exchange-plug]");
    if (!handle || !this.board) return;
    const [width, height] = this.size.split("x").map(Number);
    handle.style.transform = `translate(${this.plug.position.x + width / 2}px,${height / 2 - this.plug.position.y}px) translate(-50%,-50%)`;
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.stop.forEach((stop) => stop());
    plugDrag.current = null;
    this.renderer.dispose();
  }
}
