import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeSignal } from "./index.js";

const sender = { id: "ABC-347", name: "Alice", color: "jade" };

test("sanitizes an offer using the authenticated sender identity", () => {
  const packet = sanitizeSignal({
    t: "offer",
    to: "DEF-347",
    from: "FAK-999",
    cid: "call-1",
    mode: "audio",
    sdp: { type: "offer", sdp: "v=0\r\n" },
    me: { id: "FAK-999", name: "spoofed", color: "shu" },
    unexpected: "discard"
  }, sender);

  assert.deepEqual(packet, {
    t: "offer",
    from: "ABC-347",
    to: "DEF-347",
    cid: "call-1",
    via: "remote",
    ts: packet.ts,
    sdp: { type: "offer", sdp: "v=0\r\n" },
    me: { id: "ABC-347", name: "Alice", color: "jade" },
    mode: "audio"
  });
  assert.equal("unexpected" in packet, false);
});

test("rejects malformed, self-directed, and oversized offers", () => {
  const base = { t: "offer", to: "DEF-347", cid: "call-2", sdp: { type: "offer", sdp: "v=0" } };
  assert.equal(sanitizeSignal({ ...base, to: "bad" }, sender), null);
  assert.equal(sanitizeSignal({ ...base, to: sender.id }, sender), null);
  assert.equal(sanitizeSignal({ ...base, sdp: { type: "answer", sdp: "v=0" } }, sender), null);
  assert.equal(sanitizeSignal({ ...base, cid: "" }, sender), null);
  assert.equal(sanitizeSignal({ ...base, sdp: { type: "offer", sdp: "x".repeat(80_001) } }, sender), null);
});

test("rejects malformed ICE candidates", () => {
  assert.equal(sanitizeSignal({
    t: "ice", to: "DEF-347", cid: "call-3", c: "not-an-object"
  }, sender), null);
});

test("relays incoming-ring acknowledgements", () => {
  const packet = sanitizeSignal({
    t: "ringing",
    to: "DEF-347",
    cid: "call-ring",
    via: "remote"
  }, sender);

  assert.equal(packet.t, "ringing");
  assert.equal(packet.from, sender.id);
  assert.equal(packet.to, "DEF-347");
  assert.equal(packet.cid, "call-ring");
  assert.equal(packet.via, "remote");
});

test("relays per-peer connection acknowledgements", () => {
  const packet = sanitizeSignal({
    t: "connected",
    to: "DEF-347",
    cid: "call-4",
    via: "local",
    from: "FAK-999"
  }, sender);

  assert.equal(packet.t, "connected");
  assert.equal(packet.from, sender.id);
  assert.equal(packet.to, "DEF-347");
  assert.equal(packet.cid, "call-4");
  assert.equal(packet.via, "remote");
});
