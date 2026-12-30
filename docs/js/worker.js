// Owns the engine. The page sends commands and gets frames back.
//
// Only one frame at a time is on its way. While the page draws it, the worker already works on the next one, but it waits
// before it gets farther ahead than one frame.

import createWebCharge from '../engine/webcharge.mjs';
import { System } from './system.js';

const LONGEST_FRAME = 24;          // ms of work before a frame is sent, whatever the speed says
const CHUNK = 8;                   // ms of work before the worker looks for commands

const engine = await createWebCharge();
let system = null;
let running = false;
let waiting = false;               // a frame is on its way to the page
let scheduled = false;
let msPerSweep = 0.3;
let systemNumber = 0;
let sent = '';                     // the cloud that the page already has
let done = 0, busy = 0;            // sweeps and ms since the last frame

// Timers of a browser have pauses of 4 ms. Messages to oneself have none.
const bell = new MessageChannel();
bell.port1.onmessage = () => {
  scheduled = false;
  tick();
};
function schedule() {
  if (scheduled || !running) return;
  scheduled = true;
  bell.port2.postMessage(0);
}

/** Solve for the cloud again after its plates or rods have moved. This may not take more than a third of the time. */
const solved = { at: 0, took: 0 };
function follow() {
  const before = performance.now();
  if (!system.stale || (running && before - solved.at < 2 * solved.took)) return;
  system.refresh();
  solved.at = performance.now();
  solved.took = solved.at - before;
}

function sendFrame() {
  if (!system) return;
  follow();
  const { sim, chain, plan, cloud } = system, key = `${systemNumber} ${system.version}`;
  const frame = {
    type: 'frame', system: systemNumber, running, status: system.status, places: sim?.places() ?? null, kinds: sim?.kinds() ?? null, other: chain?.places() ?? null, profile: system.profile(), work: busy,
    plan: { kind: plan.kind, l: plan.l, z: plan.z, ions: plan.ions, length: plan.length, cell: plan.cell, radius: plan.radius, gap: plan.gap, kappa: plan.kappa, beads: plan.beads, charge: plan.charge, sign: plan.sign, held: plan.held, alone: plan.alone },
  };
  if (sent !== key) {
    frame.cloud = cloud ?? null;
    sent = key;
  }
  waiting = true;
  done = busy = 0;
  postMessage(frame);
}

function tick() {
  if (!running) return;
  const wanted = system.scene.method.speed;
  if (done >= wanted || (busy >= LONGEST_FRAME && !waiting)) {
    if (waiting) return;                                                        // 'drawn' wakes it up again
    sendFrame();
    schedule();
    return;
  }
  const n = Math.max(1, Math.min(wanted - done, Math.floor(CHUNK / msPerSweep))), before = performance.now();
  system.run(n);
  const ms = performance.now() - before;
  busy += ms;
  done += n;
  msPerSweep = Math.max(1e-3, 0.8 * msPerSweep + (0.2 * ms) / n);
  schedule();
}

const commands = {
  create({ scene }) {
    const next = new System(engine, scene);                                     // if it fails, what is on screen stays
    system?.delete();
    system = next;
    systemNumber++;
    running = false;
    msPerSweep = 0.3;
  },
  /** Other settings for the same system. If it needs a new start, it gets one, and goes on running. */
  settings({ scene }) {
    if (system.adapt(scene)) return;
    const next = new System(engine, { ...scene, saved: null });
    system.delete();
    system = next;
    systemNumber++;
    running &&= !!system.sim;                                                   // with fixed potentials there are no ions to move
  },
  forget() { system.forget(); },
  run() { running = !!system?.sim; },
  pause() { running = false; },
  step({ sweeps }) {
    running = false;
    system.run(sweeps);
  },
  /** The ions as they are now, ready for JSON */
  state() { return { places: Array.from(system.sim?.places() ?? [], (x) => Number(x.toPrecision(7))), distance: system.sim?.distance() ?? null, setup: system.plan.setup && { ...system.plan.setup, potential: undefined, open: undefined, away: undefined } }; },
};

onmessage = ({ data }) => {
  if (data.type === 'drawn') {
    waiting = false;
    schedule();
    return;
  }
  const reply = { type: 'reply', id: data.id };
  try {
    reply.value = commands[data.type](data.payload ?? {});
  } catch (error) {
    reply.error = error.message || String(error);
  }
  if (data.type !== 'state') sendFrame();                                       // first, so the page has seen the result when the command is done
  postMessage(reply);
  schedule();
};

postMessage({ type: 'ready' });
