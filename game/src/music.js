// BOOM BLOOM — music.js
// PURE note mapping: no AudioContext, no DOM, no RNG. audio.js turns
// these frequencies into sound; main.js drives the mapping from
// state.wave / state.chain.entries.length.
//
// Scale: C major pentatonic across two octaves —
//   C4 D4 E4 G4 A4 C5 D5 E5 G5 A5
// A lantern's colour is its scale degree (Coral 0, Amber 1, Jade 2,
// Azure 3, Violet 4). As a chain grows, every 5th ignition steps the
// whole melody one degree up the two-octave ladder; past the top it
// wraps one octave higher, so long chains keep climbing instead of
// clipping at the ceiling.

import { COLOR_DEGREE } from './config.js';

export const SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
];
export const SCALE_NAMES = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5', 'G5', 'A5'];

// Frequency for one ignition: colour degree + one step per 5 chain
// entries. chainIndex is 1-based (1 = first lantern lit).
export function noteFor(colorName, chainIndex) {
  const degree = COLOR_DEGREE[colorName] ?? 0;
  const step = degree + Math.floor((Math.max(1, chainIndex) - 1) / 5);
  const octave = Math.floor(step / SCALE.length);
  return SCALE[step % SCALE.length] * Math.pow(2, octave);
}

// Note name for the same ignition (for debug / HUD readouts).
export function noteNameFor(colorName, chainIndex) {
  const degree = COLOR_DEGREE[colorName] ?? 0;
  const step = degree + Math.floor((Math.max(1, chainIndex) - 1) / 5);
  const octave = Math.floor(step / SCALE.length);
  return SCALE_NAMES[step % SCALE.length] + (octave > 0 ? ' +' + octave + ' oct' : '');
}

// Grand Finale: a rising arpeggio that climbs the whole ladder, then
// lands on the top C an octave up. Length scales gently with the chain
// that triggered it (8 notes minimum, +1 per 4 extra links, max 12).
export function finaleArpeggioNotes(chainLength) {
  const n = Math.min(12, 8 + Math.floor(Math.max(0, chainLength - 12) / 4));
  const notes = [];
  for (let i = 0; i < n; i++) notes.push(SCALE[i % SCALE.length] * Math.pow(2, Math.floor(i / SCALE.length)));
  notes.push(SCALE[0] * 4); // C6 landing note
  return notes;
}

// Wave clear: a bright 3-note chime (C5 E5 G5).
export function waveClearNotes() {
  return [SCALE[5], SCALE[7], SCALE[8]];
}

// House lost: a low descending sigh (A3 -> E3 -> C3).
export function houseLostNotes() {
  return [220.0, 164.81, 130.81];
}

// Background pad: warm drone root + fifth, rooted on C. Higher waves
// lift the root a fifth (G) so the drone tightens as danger rises.
export function padNotes(wave) {
  if (wave >= 9) return [392.0, 587.33]; // G4 + D5
  if (wave >= 5) return [329.63, 493.88]; // E4 + B4
  return [261.63, 392.0]; // C4 + G4
}

// Background pulse tempo: 90 BPM at W1, +5 per wave, capped at 140.
export function bpmForWave(wave) {
  return Math.min(140, 90 + (Math.max(1, wave) - 1) * 5);
}
