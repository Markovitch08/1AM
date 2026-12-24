import * as THREE from 'three';
import { g } from '../core/ctx';
import { clamp } from '../core/util';

export interface HandIn {
  tracked: boolean;
  /** Pose relative to the play-space origin (the rig). */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  grip: boolean;
  gripDown: boolean;
  gripUp: boolean;
  trig: boolean;
  trigDown: boolean;
  /** Analogue finger curl for the hand model. */
  squeeze: number;
  pull: number;
}
const hand = (): HandIn => ({ tracked: false, p: new THREE.Vector3(), q: new THREE.Quaternion(), grip: false, gripDown: false, gripUp: false, trig: false, trigDown: false, squeeze: 0, pull: 0 });

/** A handle in a fist leans forward: it is not square to the forearm. Radians off square, checked against the Touch Plus model. */
export const LEAN = Math.PI / 6;
// Grip space has the handle along -Z and the knuckles towards -Y. The game's hands point fingertips -Z, thumb +Y.
const GRIP_FIX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN - Math.PI / 2);

/** Reads VR controllers, or mouse and keyboard, into one shape. */
export class Input {
  hands = [hand(), hand()];
  move = new THREE.Vector2();
  turn = 0;
  smoothTurn = 0;
  sprint = false;
  jump = false;
  menu = false;
  headP = new THREE.Vector3(0, 1.62, 0);
  headQ = new THREE.Quaternion();
  xr = false;
  // Desktop state.
  yaw = 0;
  pitch = 0;
  lmb = false;
  lmbDown = false;
  rmbDown = false;
  drop = false;
  private keys = new Set<string>();
  private pads: (Gamepad | null)[] = [null, null];
  private turnArmed = true;
  private jumpWas = false;
  private menuWas = false;
  locked = false;

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (!this.locked) return;
      if (e.code === 'Space') this.jump = true;
      if (e.code === 'KeyE') this.rmbDown = true;
      if (e.code === 'KeyQ') this.drop = true;
      if (e.code === 'KeyM' || e.code === 'Tab') {
        this.menu = true;
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      if (!this.locked) this.keys.clear();
    });
    addEventListener('mousemove', (e) => {
      // Browsers sometimes report a huge bogus jump while the pointer is locked.
      if (!this.locked || Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = clamp(this.pitch - e.movementY * 0.0022, -1.45, 1.4);
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.lmb = this.lmbDown = true;
      if (e.button === 2) this.rmbDown = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmb = false;
    });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  pulse(side: number, strength: number, ms: number) {
    const a = this.pads[side] as (Gamepad & { hapticActuators?: { pulse?: (s: number, ms: number) => void }[] }) | null;
    a?.hapticActuators?.[0]?.pulse?.(clamp(strength, 0, 1), ms);
  }

  read(frame?: XRFrame) {
    this.turn = 0;
    this.smoothTurn = 0;
    this.xr = !!frame && g.renderer.xr.isPresenting;
    if (this.xr) this.readXR(frame!);
    else this.readDesktop();
  }

  private readXR(frame: XRFrame) {
    const ref = g.renderer.xr.getReferenceSpace();
    if (!ref) return;
    const v = frame.getViewerPose(ref);
    if (v) {
      const { position: p, orientation: o } = v.transform;
      this.headP.set(p.x, p.y, p.z);
      this.headQ.set(o.x, o.y, o.z, o.w);
    }
    this.move.set(0, 0);
    let sprint = false;
    let jump = false;
    let menu = false;
    const trig = this.hands.map((h) => h.trig);
    for (const h of this.hands) {
      h.tracked = false;
      // A controller that drops out must not leave its trigger stuck on.
      h.trig = h.trigDown = h.gripDown = h.gripUp = false;
    }
    for (const src of frame.session.inputSources) {
      const side = src.handedness === 'left' ? 0 : src.handedness === 'right' ? 1 : -1;
      if (side < 0) continue;
      const h = this.hands[side];
      const pose = src.gripSpace && frame.getPose(src.gripSpace, ref);
      if (pose) {
        const { position: p, orientation: o } = pose.transform;
        h.p.set(p.x, p.y, p.z);
        h.q.set(o.x, o.y, o.z, o.w).multiply(GRIP_FIX);
        h.tracked = true;
      }
      const pad = src.gamepad;
      this.pads[side] = pad ?? null;
      if (!pad) continue;
      const b = (i: number) => pad.buttons[i]?.value ?? 0;
      // Hysteresis so a tired squeeze does not drop things.
      this.press(h, b(1) > (h.grip ? 0.25 : 0.55), b(0) > (trig[side] ? 0.25 : 0.5), trig[side]);
      h.squeeze = b(1);
      // A finger lifted off the trigger points, which is how people press buttons.
      h.pull = Math.max(b(0), pad.buttons[0]?.touched ? 0.3 + 0.6 * b(1) : 0);
      const ax = pad.axes[2] ?? pad.axes[0] ?? 0;
      const ay = pad.axes[3] ?? pad.axes[1] ?? 0;
      if (side === 0) {
        if (Math.hypot(ax, ay) > 0.16) this.move.set(ax, ay);
        if (b(3) > 0.5) sprint = true;
        if (b(5) > 0.5) menu = true;
      } else {
        this.smoothTurn = Math.abs(ax) > 0.2 ? ax : 0;
        if (Math.abs(ax) > 0.65 && this.turnArmed) {
          this.turn = Math.sign(ax);
          this.turnArmed = false;
        } else if (Math.abs(ax) < 0.35) this.turnArmed = true;
        if (b(4) > 0.5) jump = true;
      }
    }
    this.sprint = sprint;
    this.jump = jump && !this.jumpWas;
    this.menu = menu && !this.menuWas;
    this.jumpWas = jump;
    this.menuWas = menu;
  }

  private press(h: HandIn, grip: boolean, trig: boolean, trigWas: boolean) {
    h.gripDown = grip && !h.grip;
    h.gripUp = !grip && h.grip;
    h.trigDown = trig && !trigWas;
    h.grip = grip;
    h.trig = trig;
  }

  private readDesktop() {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    this.move.set(k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), k('KeyS') + k('ArrowDown') - k('KeyW') - k('ArrowUp'));
    if (this.move.length() > 1) this.move.normalize();
    this.sprint = !!k('ShiftLeft');
    this.headP.set(0, 1.62, 0);
    this.headQ.setFromEuler(new THREE.Euler(this.pitch, 0, 0));
  }

  /** Clears one-shot flags at the end of the frame. */
  flush() {
    this.lmbDown = this.rmbDown = this.drop = false;
    if (!this.xr) this.jump = this.menu = false;
  }
}
