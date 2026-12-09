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

  assert.match(result, /PC:connecting/);
  assert.match(result, /ICE:checking/);
  assert.match(result, /Data:connecting/);
  assert.match(result, /相手確認:未/);
});
