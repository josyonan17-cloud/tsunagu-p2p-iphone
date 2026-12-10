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
    hello() {},
    ensureMedia: () => new Promise(() => {}),
    waitIce: async () => {},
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

test("incoming call preserves the caller's call ID for the answer and ICE", async () => {
  const onOffer = extractFunction("async function onOffer(m){", "\nasync function acceptCall()");
  const context = {
    R: { call: null, msgs: [], pending: [], spark: [], timers: [] },
    peer: () => null,
    newCall: (peerObj, dir, via) => ({ id: "generated-id", peer: peerObj, dir, via }),
    hello() {},
    $: () => ({ classList: { add() {} } }),
    lock() {},
    renderIncoming() {},
    A: { ringStart() {} },
    vib() {},
    setTimeout: () => 0
  };

  await vm.runInNewContext(`${onOffer}; onOffer({cid:"caller-id",from:"remote-id",me:{name:"Peer",color:"jade"},sdp:{type:"offer",sdp:"offer"}})`, context);

  assert.equal(context.R.call.id, "caller-id");
  assert.equal(context.R.call.remoteOffer.sdp, "offer");
});

test("call signaling does not wait for ICE gathering or microphone permission delays", () => {
  const html = fs.readFileSync(new URL("../Qwen_html_20261209_g6hhmgutg.html", import.meta.url), "utf8");
  const startCall = extractFunction("async function startCall(id){", "\nasync function onOffer");
  const acceptCall = extractFunction("async function acceptCall(){", "\nfunction rejectCall");
  assert.doesNotMatch(startCall, /await waitIce\(R\.pc\)/);
  assert.doesNotMatch(acceptCall, /await waitIce\(pc\)/);
  assert.match(acceptCall, /setTimeout\(\(\)=>resolve\(null\),300\)/);
});

test("call screen includes an accelerating infinity light icon", () => {
  const html = fs.readFileSync(new URL("../Qwen_html_20261209_g6hhmgutg.html", import.meta.url), "utf8");
  assert.match(html, /class="infinity-runner"/);
  assert.match(html, /track-live/);
  assert.match(html, /\.infinity-runner \.track-live\{[^}]*stroke:#4dc3ff/);
  assert.match(html, /\.infinity-runner \.light\{[^}]*stroke:#8fdcff/);
  assert.match(html, /@keyframes infinity-trace/);
  assert.match(html, /repeatCount="indefinite"/);
});

test("call animation loop redraws the live microphone input waveform", () => {
  const loop = extractFunction("function loop(t){", "\nfunction drawLevels()");
  assert.match(loop, /if\(R\.call\)\{drawLevels\(\);drawMicWave\(\)\}/);
  assert.match(html, /const o=R\.an\.local;[\s\S]*o\.an\.getByteTimeDomainData\(o\.buf\)/);
});

test("profile palette contains 12 ordered colors and patterns", () => {
  const html = fs.readFileSync(new URL("../Qwen_html_20261209_g6hhmgutg.html", import.meta.url), "utf8");
  for (const name of ["赤","橙","黄","緑","水","青","紫","白","黒","ネオン","斜め柄","レインボー"]) {
    assert.match(html, new RegExp(`n:"${name}"`));
  }
});

test("design menu contains classic and five structural themes", () => {
  const html = fs.readFileSync(new URL("../Qwen_html_20261209_g6hhmgutg.html", import.meta.url), "utf8");
  assert.match(html, /data-a="themes"/);
  assert.match(html, /classic:\{name:"クラシック"/);
  assert.match(html, /editorial:\{name:"Editorial"/);
  assert.match(html, /nocturne:\{name:"Nocturne"/);
  assert.match(html, /soft:\{name:"Soft"/);
  assert.match(html, /precision:\{name:"Precision"/);
  assert.match(html, /focus:\{name:"Focus"/);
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

test("ICE configuration includes public TURN fallback endpoints", () => {
  const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /turn:openrelay\.metered\.ca:80/);
  assert.match(html, /turns:openrelay\.metered\.ca:443/);
  assert.match(html, /username:"openrelayproject"/);
  assert.match(html, /credential:"openrelayproject"/);
});

test("data-channel profile acts as a remote confirmation fallback", () => {
  const onDataFunction = extractFunction("function onData(d){", "\nfunction pushMsg()");
  const call = { peer: { name: "Old", color: "shu" }, localConnected: true };
  let ackSent = 0;
  let finishCount = 0;
  const context = {
    R: { call, msgs: [] },
    sendConnectionAck: () => { ackSent++; },
    finishCallConnection: () => { finishCount++; },
    renderCall() {},
    pushMsg() {},
    vib() {},
    now: () => 1,
    esc: value => value
  };

  vm.runInNewContext(`${onDataFunction}; onData({t:"profile",me:{name:"Peer",color:"jade"}})`, context);

  assert.equal(call.remoteConnected, true);
  assert.equal(call.peer.name, "Peer");
  assert.equal(call.peer.color, "jade");
  assert.equal(ackSent, 1);
  assert.equal(finishCount, 1);
});

test("ICE restart uses the renegotiation signal and runs at most once", async () => {
  const restartIce = extractFunction("async function restartIce(){", "\nfunction startConnectionTimeout");
  const iceHelpers = extractFunction("function sendIceCandidate(candidate,call){", "\nfunction finishCallConnection");
  const sent = [];
  const call = {
    id: "call-id",
    peer: { id: "ZZZ-ZZZ" },
    via: "remote",
    iceRestartAttempted: false,
    iceRestartWaiting: false,
    holdLocalIce: false,
    pendingLocalIce: []
  };
  let context;
  const pc = {
    signalingState: "stable",
    createOffer: async options => {
      assert.equal(options.iceRestart, true);
      return { type: "offer", sdp: "restart-offer" };
    },
    setLocalDescription: async description => {
      pc.localDescription = description;
      pc.signalingState = "have-local-offer";
      context.sendIceCandidate({ toJSON: () => ({ candidate: "restart-candidate" }) }, call);
    }
  };
  context = {
    R: { call, pc },
    ME: { id: "AAA-AAA" },
    updateConnectionDetails() {},
    send: packet => sent.push(packet),
    console
  };
  const result = await vm.runInNewContext(`${iceHelpers}; ${restartIce}; restartIce()`, context);

  assert.equal(result, true);
  assert.equal(call.iceRestartAttempted, true);
  assert.equal(sent[0].t, "screen-offer");
  assert.equal(sent[0].sdp.sdp, "restart-offer");
  assert.equal(sent[1].t, "ice");
  assert.equal(sent[1].c.candidate, "restart-candidate");
  assert.equal(call.holdLocalIce, false);
  assert.equal(call.pendingLocalIce.length, 0);
  assert.equal(await vm.runInNewContext(`${iceHelpers}; ${restartIce}; restartIce()`, context), false);
  assert.equal(sent.length, 2);
});

test("ICE restart waits for an in-progress signaling exchange", async () => {
  const restartIce = extractFunction("async function restartIce(){", "\nfunction startConnectionTimeout");
  const call = {
    id: "call-id",
    peer: { id: "remote-id" },
    via: "remote",
    iceRestartAttempted: false,
    iceRestartWaiting: false
  };
  let offerCount = 0;
  const result = await vm.runInNewContext(`${restartIce}; restartIce()`, {
    R: { call, pc: { signalingState: "have-local-offer", createOffer: async () => { offerCount++; } } },
    ME: { id: "local-id" },
    updateConnectionDetails() {},
    send() { throw new Error("An unstable peer must not send an offer"); },
    console
  });

  assert.equal(result, false);
  assert.equal(offerCount, 0);
  assert.equal(call.iceRestartAttempted, false);
  assert.equal(call.iceRestartWaiting, true);
});

test("simultaneous ICE restart offers are resolved by the polite peer", async () => {
  const handleScreenOffer = extractFunction("async function handleScreenOffer(m){", "\nasync function handleScreenAnswer");
  async function run(localId, remoteId) {
    const events = [];
    const sent = [];
    const call = {
      id: "call-id",
      peer: { id: remoteId },
      via: "remote",
      iceRestartWaiting: true,
      restartOfferInProgress: true,
      restartOfferCancelled: false
    };
    const pc = {
      signalingState: "have-local-offer",
      localDescription: { type: "offer", sdp: "local" },
      setLocalDescription: async description => {
        events.push(description.type);
        pc.signalingState = description.type === "rollback" ? "stable" : "stable";
      },
      setRemoteDescription: async description => {
        events.push(`remote-${description.type}`);
        pc.signalingState = "have-remote-offer";
      },
      createAnswer: async () => ({ type: "answer", sdp: "answer" })
    };
    const context = {
      R: { call, pc },
      ME: { id: localId },
      RTCSessionDescription: function (description) { return description; },
      flushIce: async () => {},
      send: packet => sent.push(packet),
      updateConnectionDetails() {},
      console,
      toast: message => { throw new Error(message); }
    };

    await vm.runInNewContext(`${handleScreenOffer}; handleScreenOffer({cid:"call-id",from:"${remoteId}",sdp:{type:"offer",sdp:"remote"}})`, context);
    return { events, sent, call };
  }

  const polite = await run("ZZZ-ZZZ", "AAA-AAA");
  assert.deepEqual(polite.events, ["rollback", "remote-offer", "answer"]);
  assert.equal(polite.sent[0].t, "screen-answer");
  assert.equal(polite.call.restartOfferCancelled, true);

  const impolite = await run("AAA-AAA", "ZZZ-ZZZ");
  assert.deepEqual(impolite.events, []);
  assert.equal(impolite.sent.length, 0);
});

test("ICE candidates are buffered during renegotiation and flushed after the answer", async () => {
  const onIce = extractFunction("async function onIce(m){", "\nfunction recordIceError");
  const recordIceError = extractFunction("function recordIceError(error){", "\nasync function flushIce");
  const flushIce = extractFunction("async function flushIce(){", "\nfunction sendIceCandidate");
  const candidateMatches = extractFunction("function candidateMatchesRemoteDescription(pc,candidate){", "\nasync function flushIce");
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
    candidateMatchesRemoteDescription: () => true,
    updateConnectionDetails() {},
    console
  };
  await vm.runInNewContext(`${onIce}; ${recordIceError}; ${candidateMatches}; ${flushIce}; onIce({cid:"call-id",c:{candidate:"candidate"}})`, context);
  assert.equal(context.R.pending.length, 1);
  assert.equal(added.length, 0);

  pc.signalingState = "stable";
  await vm.runInNewContext(`${recordIceError}; ${candidateMatches}; ${flushIce}; flushIce()`, context);
  assert.equal(context.R.pending.length, 0);
  assert.equal(added.length, 1);
});

test("ICE candidates for a restart wait for its matching remote SDP", async () => {
  const onIce = extractFunction("async function onIce(m){", "\nfunction recordIceError");
  const candidateMatches = extractFunction("function candidateMatchesRemoteDescription(pc,candidate){", "\nasync function flushIce");
  const flushIce = extractFunction("async function flushIce(){", "\nfunction sendIceCandidate");
  const added = [];
  const pc = {
    remoteDescription: { type: "answer", sdp: "a=ice-ufrag:old-remote" },
    signalingState: "stable",
    addIceCandidate: async candidate => added.push(candidate)
  };
  const context = {
    R: { call: { id: "call-id" }, pc, pending: [] },
    RTCIceCandidate: function (candidate) { return candidate; },
    candidateMatchesRemoteDescription: undefined,
    recordIceError() {},
    updateConnectionDetails() {},
    console
  };
  await vm.runInNewContext(`${onIce}; ${candidateMatches}; ${flushIce}; onIce({cid:"call-id",c:{candidate:"candidate",usernameFragment:"new-remote"}})`, context);
  assert.equal(context.R.pending.length, 1);
  assert.equal(added.length, 0);

  pc.remoteDescription = { type: "offer", sdp: "a=ice-ufrag:new-remote" };
  pc.signalingState = "have-remote-offer";
  await vm.runInNewContext(`${candidateMatches}; ${flushIce}; flushIce()`, context);
  assert.equal(context.R.pending.length, 0);
  assert.equal(added.length, 1);
});
