// BOOM BLOOM — hangtime.js
// Hang Time (hold Shift): slows the simulation so the player can place a
// precise blast. Meter: max 100, drains 40/s while held, refills 10/s
// while idle, +20 whenever a chain reaches length >= 5.
// While active: time scale 0.3 and render shows the predicted blast-radius
// circle at the cursor (render.js reads state.hang.active).
// NOTE on clocks: the meter drains in REAL seconds (the player holds the
// key in real time); the sim itself advances in SCALED seconds. main.js
// passes both dt (real) and the active flag; timeScale() is what the sim
// multiplies its step by.

import { HANG } from './config.js';

export function createHang() {
  return { meter: HANG.MAX, active: false, refundedAtChain: 0 };
}

export function timeScale(hang) {
  return hang.active ? HANG.TIME_SCALE : 1;
}

// `holding` = Shift currently held. Returns whether Hang Time is active
// this step. Refund hook: call noteChainLength(hang, n) from main.js when
// a chain grows — the +20 refund fires once per chain at length >= 5.
export function updateHang(hang, dtReal, holding, chainLength) {
  if (holding && hang.meter > 0) {
    hang.active = true;
    hang.meter -= HANG.DRAIN * dtReal;
    if (hang.meter <= 0) {
      hang.meter = 0;
      hang.active = false;
    }
  } else {
    hang.active = false;
    hang.meter += HANG.REFILL * dtReal;
    if (hang.meter > HANG.MAX) hang.meter = HANG.MAX;
  }
  if (chainLength >= HANG.CHAIN_REFUND_AT && hang.refundedAtChain !== chainLength) {
    // Refund once per chain: main.js resets refundedAtChain when a new
    // chain starts; the guard here is the chain length value itself.
    hang.refundedAtChain = chainLength;
    hang.meter = Math.min(HANG.MAX, hang.meter + HANG.CHAIN_BONUS);
  }
  return hang.active;
}

export function resetHangRefund(hang) {
  hang.refundedAtChain = 0;
}
