import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../Qwen_html_20261209_g6hhmgutg.html", import.meta.url), "utf8");

function extractFunction(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Could not find ${startMarker}`);
  return html.slice(start, end);
}

test("acceptCall sends the SDP answer while microphone permission is pending", async () => {
  const send = [];
  const call = {
    id: "call-id",
    phase: "incoming",
    peer: { id: "remote-id" },
    remoteOffer: { type: "offer", sdp: "offer" },
    mode: "audio"
  };
  const audioTransceiver = {
    sender: { replaceTrack: async () => {} },
    receiver: { track: { kind: "audio" } },
    direction: "recvonly"
  };
  const pc = {
    addTransceiver() {},
    setRemoteDescription: async () => {},
    getTransceivers: () => [audioTransceiver],
    createAnswer: async () => ({ type: "answer", sdp: "answer" }),
    setLocalDescription: async description => { pc.localDescription = description; },
    close() {}
  };
  const context = {
    R: { call, micTrack: null },
    A: { ringStop() {}, ensure() {} },
    $: () => ({ classList: { remove() {} } }),
    openCall() {},
    renderCall() {},
    ensureMedia: () => new Promise(() => {}),
    makePC: () => pc,
    RTCSessionDescription: function (description) { return description; },
    flushIce: async () => {},
    send: packet => send.push(packet),
    startConnectionTimeout() {},
    ME: { id: "local-id", name: "Local", color: "shu" },
    console,
    Promise,
    setTimeout,
    clearTimeout,
    toast: message => { throw new Error(message); }
  };
  const acceptCall = extractFunction("async function acceptCall(){", "\nfunction rejectCall");

  await vm.runInNewContext(`${acceptCall}; acceptCall()`, context);

  assert.equal(send.filter(packet => packet.t === "answer").length, 1);
  assert.equal(send[0].cid, "call-id");
  assert.equal(audioTransceiver.direction, "sendrecv");
});

test("connection diagnostics include the ICE, peer-ack, and data-channel states", () => {
  const describeConnection = extractFunction("function connectionDetails(){", "\nfunction updateConnectionDetails");
  const result = vm.runInNewContext(`${describeConnection}; connectionDetails()`, {
    R: {
      pc: { connectionState: "connecting", iceConnectionState: "checking", signalingState: "stable" },
      dc: { readyState: "connecting" },
      call: { remoteConnected: false }
    }
  });

  assert.match(result, /通話回線:接続中/);
  assert.match(result, /ネット経路:経路確認中/);
  assert.match(result, /文字:接続中/);
  assert.match(result, /相手確認:未/);
});

test("ICE restart uses the renegotiation signal and runs at most once", async () => {
  const restartIce = extractFunction("async function restartIce(){", "\nfunction startConnectionTimeout");
  const sent = [];
  const call = {
    id: "call-id",
    peer: { id: "remote-id" },
    via: "remote",
    iceRestartAttempted: false
  };
  const pc = {
    createOffer: async options => {
      assert.equal(options.iceRestart, true);
      return { type: "offer", sdp: "restart-offer" };
    },
    setLocalDescription: async description => { pc.localDescription = description; }
  };
  const result = await vm.runInNewContext(`${restartIce}; restartIce()`, {
    R: { call, pc },
    updateConnectionDetails() {},
    send: packet => sent.push(packet),
    console
  });

  assert.equal(result, true);
  assert.equal(call.iceRestartAttempted, true);
  assert.equal(sent[0].t, "screen-offer");
  assert.equal(sent[0].sdp.sdp, "restart-offer");
  assert.equal(await vm.runInNewContext(`${restartIce}; restartIce()`, {
    R: { call, pc },
    updateConnectionDetails() {},
    send: packet => sent.push(packet),
    console
  }), false);
  assert.equal(sent.length, 1);
});

test("ICE candidates are buffered during renegotiation and flushed after the answer", async () => {
  const onIce = extractFunction("async function onIce(m){", "\nfunction recordIceError");
  const recordIceError = extractFunction("function recordIceError(error){", "\nasync function flushIce");
  const flushIce = extractFunction("async function flushIce(){", "\nfunction finishCallConnection");
  const added = [];
  const pc = {
    remoteDescription: { type: "answer" },
    signalingState: "have-local-offer",
    addIceCandidate: async candidate => added.push(candidate)
  };
  const context = {
    R: { call: { id: "call-id" }, pc, pending: [] },
    RTCIceCandidate: function (candidate) { return candidate; },
    recordIceError: () => {},
    updateConnectionDetails() {},
    console
  };
  await vm.runInNewContext(`${onIce}; ${recordIceError}; ${flushIce}; onIce({cid:"call-id",c:{candidate:"candidate"}})`, context);
  assert.equal(context.R.pending.length, 1);
  assert.equal(added.length, 0);

  pc.signalingState = "stable";
  await vm.runInNewContext(`${recordIceError}; ${flushIce}; flushIce()`, context);
  assert.equal(context.R.pending.length, 0);
  assert.equal(added.length, 1);
});
