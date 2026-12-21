// Correctness + timing check for the MP4 probe on the bundled clips.
import fs from "node:fs";
import { probeMp4 } from "../lib/media/mp4.ts";

const expected: Record<string, [number, number]> = { "sample-720p.mp4": [1280, 720], "sample-480p.mp4": [854, 480], "sample-360p.mp4": [640, 360] };
for (const [file, [w, h]] of Object.entries(expected)) {
  const buf = fs.readFileSync(`media/${file}`);
  const p = probeMp4(buf);
  const ok = p.width === w && p.height === h && Math.abs(p.duration_s - 20) < 0.5;
  const n = 2000;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) probeMp4(buf);
  const us = ((performance.now() - t0) / n) * 1000;
  console.log(`${file.padEnd(18)} ${String(p.width + "x" + p.height).padEnd(9)} ${p.duration_s.toFixed(2)}s  ${ok ? "ok " : "BAD"}  ${us.toFixed(1)} µs/probe`);
  if (!ok) process.exitCode = 1;
}
