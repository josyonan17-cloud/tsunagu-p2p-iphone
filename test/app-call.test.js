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
  for (const file of ["../index.html", "../Qwen_html_20261209_g6hhmgutg.html"]) {
    const html = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    const match = html.match(/<svg class="infinity-runner"[\s\S]*?<\/svg>/);
    assert.ok(match, `${file} should contain the call icon`);
    const svg = match[0];
    assert.match(svg, /class="track-live" pathLength="244"/);
    assert.match(svg, /class="track-tail far"/);
    assert.match(svg, /class="track-bloom"/);
    assert.match(svg, /class="track-live-inner"/);
    assert.match(svg, /class="track-filament"/);
    assert.match(svg, /class="track-core"/);
    assert.doesNotMatch(svg, /class="track" d=/);
    assert.doesNotMatch(svg, /fill="#000000"/);
    assert.match(html, /\.infinity-runner \.track-live\{[^}]*stroke:url\(#infinity-live-gradient\)/);
    assert.match(html, /\.infinity-runner \.track-live\{[^}]*stroke-width:1\.8/);
    assert.match(html, /\.infinity-runner \.track-tail\{[^}]*stroke-width:2\.2;[^}]*stroke-dasharray:8 114/);
    assert.match(html, /animation:infinity-trace 2s linear infinite/);
    assert.match(html, /0%\{stroke-dashoffset:122;animation-timing-function:cubic-bezier/);
    assert.match(html, /75%\{stroke-dashoffset:-92\.72;animation-timing-function:cubic-bezier/);
    assert.match(html, /<stop class="slow-color-left" offset="0" stop-color="#1877b8"\/>/);
    assert.match(html, /<stop class="slow-color-right" offset="1" stop-color="#8fdcff"\/>/);
    assert.match(html, /phase>=864\.6&&infinityColorStage<1/);
    assert.match(html, /phase>=1500&&infinityColorStage<2/);
    assert.match(html, /@keyframes infinity-trace/);
    assert.match(html, /repeatCount="indefinite"/);
  }
});

test("chat draft survives rerenders and chat refresh fills the call screen", () => {
  const capture = extractFunction("function captureChatInputState(){", "\nfunction restoreChatInputState");
  const restore = extractFunction("function restoreChatInputState(state){", "\nfunction renderCall");
  const oldInput = {
    value: "入力中のメッセージ",
    selectionStart: 2,
    selectionEnd: 8,
    selectionDirection: "forward",
    disabled: false
  };
  const context = {
    currentInput: oldInput,
    document: { activeElement: oldInput },
    $(selector) { return selector === "#chatInput" ? context.currentInput : null; }
  };
  const state = vm.runInNewContext(`${capture}; captureChatInputState()`, context);
  const newInput = {
    value: "",
    disabled: false,
    focus() { context.document.activeElement = this; },
    setSelectionRange(start, end, direction) {
      this.selectionStart = start;
      this.selectionEnd = end;
      this.selectionDirection = direction;
    }
  };
  context.currentInput = newInput;
  vm.runInNewContext(`${restore}; restoreChatInputState(state)`, { ...context, state });

  assert.equal(newInput.value, oldInput.value);
  assert.equal(context.document.activeElement, newInput);
  assert.deepEqual(
    [newInput.selectionStart, newInput.selectionEnd, newInput.selectionDirection],
    [2, 8, "forward"]
  );

  const refreshPresence = extractFunction("function refreshPresence(){", "\nfunction updateBadges");
  let callRenders = 0;
  vm.runInNewContext(`${refreshPresence}; refreshPresence()`, {
    updateBadges() {},
    U: { view: "call" },
    R: { call: {} },
    renderCall() { callRenders++; }
  });
  assert.equal(callRenders, 0);

  for (const file of ["../index.html", "../Qwen_html_20261209_g6hhmgutg.html"]) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /\.coverlay\.chat-fullscreen \.chat\{[^}]*position:absolute;inset:0/);
    assert.match(source, /class="stickers" role="group" aria-label="スタンプ"/);
    assert.match(source, /data-a="sticker"/);
    assert.match(source, /はい、聞こえるよ/);
    assert.match(source, /今向かっています/);
    assert.match(source, /case"call-settings"/);
  }
});

test("call animation loop redraws the live microphone input waveform", () => {
  const loop = extractFunction("function loop(t){", "\nfunction drawLevels()");
  assert.match(loop, /if\(R\.call\)\{updateInfinityColors\(\);drawLevels\(\);drawMicWave\(\)\}/);
  assert.match(html, /const o=R\.an\.local;[\s\S]*o\.an\.getByteTimeDomainData\(o\.buf\)/);
});

test("infinity light starts red and green, then randomizes later slow sections", () => {
  const update = extractFunction("function updateInfinityColors(){", "\nlet raf=null,last=0;");
  const left = { style: {} };
  const right = { style: {} };
  const gradient = { querySelector: selector => selector === ".slow-color-left" ? left : right };
  const live = {
    getAnimations: () => [{ animationName: "infinity-trace", currentTime: 1499 }],
    ownerSVGElement: { querySelector: () => gradient }
  };
  const context = {
    document: { querySelector: () => live },
    infinityColorLive: null,
    infinityColorCycle: -1,
    infinityColorStage: -1,
    infinityLastColorPair: null,
    Math: { floor: Math.floor, random: () => 0 },
    console
  };
  const run = () => vm.runInNewContext(`${update}; updateInfinityColors()`, context);

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 800 }];
  run();
  assert.equal(left.style.stopColor, "#1877b8");
  assert.equal(right.style.stopColor, "#8fdcff");

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 900 }];
  run();
  assert.equal(left.style.stopColor, "#ff4d5a");
  assert.equal(right.style.stopColor, "#b76bff");
  assert.equal(left.style.transition, "stop-color 220ms cubic-bezier(.2,.75,.25,1)");

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 1500 }];
  run();
  assert.equal(left.style.stopColor, "#ff4d5a");
  assert.equal(right.style.stopColor, "#42dd83");
  assert.equal(left.style.transition, "stop-color 220ms cubic-bezier(.2,.75,.25,1)");
  const previousColorPair = context.infinityLastColorPair;

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 1700 }];
  run();
  assert.equal(left.style.stopColor, "#ff4d5a");
  assert.equal(right.style.stopColor, "#42dd83");

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 2000 }];
  run();
  assert.equal(left.style.stopColor, "#1877b8");
  assert.equal(right.style.stopColor, "#8fdcff");

  live.getAnimations = () => [{ animationName: "infinity-trace", currentTime: 3500 }];
  run();
  assert.notEqual(context.infinityLastColorPair, previousColorPair);
  assert.equal(context.infinityLastColorPair, "0:1");
});

test("standalone infinity SVG loops one full lap with alternating speed", () => {
  const svg = fs.readFileSync(new URL("../infinity-svg-preview.svg", import.meta.url), "utf8");
  assert.match(svg, /pathLength="244"/);
  assert.match(svg, /stroke-dasharray="8 114"/);
  assert.match(svg, /stroke-width="1\.8"/);
  assert.match(svg, /opacity="\.06"/);
  assert.match(svg, /opacity="\.12"/);
  assert.match(svg, /opacity="\.26"/);
  assert.doesNotMatch(svg, /stroke="#020711"|stroke="url\(#track\)"/);
  assert.doesNotMatch(svg, /fill="#000000"/);
  assert.match(svg, /<stop class="slow-color-left" offset="0" stop-color="#1877b8"\/>/);
  assert.match(svg, /<stop class="slow-color-right" offset="1" stop-color="#8fdcff"\/>/);
  assert.match(svg, /values="[^"]*;#ffe34d;/);
  assert.match(svg, /values="[^"]*;#42dd83;/);
  assert.match(svg, /values="[^"]*;#4d8dff;/);
  assert.match(svg, /stroke="url\(#infinity-live-gradient\)"/);
  assert.match(svg, /values="122;-92\.72;-122"/);
  assert.match(svg, /dur="2s"/);
  assert.match(svg, /calcMode="spline" keySplines="[^"]+" repeatCount="indefinite"/);
  assert.match(svg, /phase >= 1500 && colorStage < 2/);
  assert.match(svg, /Math\.random\(\)/);
  assert.doesNotMatch(svg, /M47 16L47\.8/);
  assert.match(html, /\.track-live\{[^}]*stroke:url\(#infinity-live-gradient\)/);
  assert.match(html, /id="infinity-live-gradient" gradientUnits="userSpaceOnUse" x1="42" y1="19" x2="52" y2="19"/);
  assert.doesNotMatch(html, /class="intersection-flash"/);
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
