const PEER_ID_RE = /^[A-Z0-9]{3}-[A-Z0-9]{3}$/;
const SECRET_RE = /^[a-f0-9]{64}$/;
const COLORS = new Set(["shu", "amber", "gold", "jade", "azure", "violet", "magenta"]);
const SIGNAL_TYPES = new Set([
  "offer", "answer", "ringing", "ice", "connected", "cancel", "reject", "busy", "hangup",
  "screen-offer", "screen-answer"
]);
const MAX_MESSAGE_LENGTH = 100_000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function normalizedId(value) {
  return typeof value === "string" && PEER_ID_RE.test(value) ? value : null;
}

function cleanProfile(value) {
  if (!value || typeof value !== "object") return null;
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const color = typeof value.color === "string" && COLORS.has(value.color) ? value.color : "shu";
  if (!name || name.length > 18 || /[\u0000-\u001f]/.test(name)) return null;
  return { name, color };
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function digestSecret(secret) {
  const bytes = new TextEncoder().encode(secret);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function sanitizeSignal(message, sender) {
  if (!message || typeof message !== "object" || !SIGNAL_TYPES.has(message.t)) return null;
  const to = normalizedId(message.to);
  const cid = typeof message.cid === "string" && message.cid.length > 0 && message.cid.length <= 64 ? message.cid : null;
  if (!to || to === sender.id || !cid) return null;

  const packet = { t: message.t, from: sender.id, to, cid, via: "remote", ts: Date.now() };
  if (message.t === "offer" || message.t === "answer" ||
      message.t === "screen-offer" || message.t === "screen-answer") {
    const sdp = message.sdp;
    const expectedSdpType = message.t.endsWith("offer") ? "offer" : "answer";
    if (!sdp || typeof sdp !== "object" ||
        sdp.type !== expectedSdpType ||
        typeof sdp.sdp !== "string" || sdp.sdp.length > 80_000) return null;
    packet.sdp = { type: sdp.type, sdp: sdp.sdp };
    if (message.t === "offer") {
      packet.me = { id: sender.id, name: sender.name, color: sender.color };
      packet.mode = message.mode === "text" ? "text" : "audio";
    } else if (message.t === "answer") {
      packet.me = { id: sender.id, name: sender.name, color: sender.color };
    }
  } else if (message.t === "ice") {
    if (!message.c || typeof message.c !== "object" ||
        JSON.stringify(message.c).length > 4096) return null;
    packet.c = message.c;
  }
  return packet;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "tsunagu-signaling" });
    if (url.pathname !== "/ws") return new Response("Not found", { status: 404 });
    if (request.headers.get("Origin") !== env.APP_ORIGIN) {
      return new Response("Forbidden", { status: 403 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket required", { status: 426 });
    }

    const peerId = normalizedId(url.searchParams.get("peerId"));
    if (!peerId) return new Response("Invalid peer ID", { status: 400 });
    const id = env.PEERS.idFromName(peerId);
    return env.PEERS.get(id).fetch(request);
  }
};

export class PeerSession {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.queue = Promise.resolve();
    this.callWindowAt = 0;
    this.callCount = 0;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/presence" && request.method === "GET") return json(this.presence(request));
    if (url.pathname === "/relay" && request.method === "POST") {
      return this.relay(request);
    }
    if (url.pathname !== "/ws" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Not found", { status: 404 });
    }

    const peerId = normalizedId(url.searchParams.get("peerId"));
    if (!peerId) return new Response("Invalid peer ID", { status: 400 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.serializeAttachment({ requestedId: peerId, authenticated: false });
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    this.queue = this.queue
      .then(() => this.handleMessage(ws, message))
      .catch(error => {
        console.error("Signaling message failed", error);
        this.send(ws, { t: "error", message: "シグナリング処理に失敗しました" });
      });
  }

  async handleMessage(ws, raw) {
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_MESSAGE_LENGTH) {
      ws.close(1009, "message too large");
      return;
    }
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      this.send(ws, { t: "error", message: "不正なメッセージです" });
      return;
    }
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      this.send(ws, { t: "error", message: "不正なメッセージです" });
      if (!ws.deserializeAttachment()?.authenticated) ws.close(1008, "invalid message");
      return;
    }

    const attachment = ws.deserializeAttachment() || {};
    if (!attachment.authenticated) {
      await this.authenticate(ws, attachment, message);
      return;
    }

    if (message.t === "status") {
      this.updateStatus(ws, attachment, message);
    } else if (message.t === "presence-query") {
      await this.queryPresence(ws, message.ids);
    } else if (message.t === "signal") {
      await this.forward(ws, attachment, message.message);
    } else {
      this.send(ws, { t: "error", message: "未対応のシグナリングメッセージです" });
    }
  }

  async authenticate(ws, attachment, message) {
    const id = normalizedId(message.id);
    const profile = cleanProfile({ name: message.name, color: message.color });
    if (message.t !== "auth" || !id || id !== attachment.requestedId ||
        typeof message.secret !== "string" || !SECRET_RE.test(message.secret) || !profile) {
      this.send(ws, { t: "auth-error", message: "プロフィール認証に失敗しました" });
      ws.close(1008, "authentication failed");
      return;
    }

    const key = `owner:${id}`;
    const secretHash = await digestSecret(message.secret);
    const owner = await this.ctx.storage.get(key);
    if (owner && !constantTimeEqual(owner.secretHash, secretHash)) {
      this.send(ws, { t: "auth-error", message: "このIDは別の端末に登録されています" });
      ws.close(1008, "identity already registered");
      return;
    }
    if (!owner) await this.ctx.storage.put(key, { secretHash, createdAt: Date.now() });

    ws.serializeAttachment({
      requestedId: id,
      authenticated: true,
      id,
      name: profile.name,
      color: profile.color,
      busy: false,
      lastPresenceQuery: 0,
      rateWindowAt: Date.now(),
      rateCount: 0
    });
    this.send(ws, { t: "ready", id });
  }

  updateStatus(ws, attachment, message) {
    const profile = cleanProfile({ name: message.name, color: message.color });
    if (!profile || typeof message.busy !== "boolean") {
      this.send(ws, { t: "error", message: "状態の更新に失敗しました" });
      return;
    }
    ws.serializeAttachment({ ...attachment, ...profile, busy: message.busy });
  }

  async queryPresence(ws, ids) {
    const attachment = ws.deserializeAttachment() || {};
    const now = Date.now();
    if (now - (attachment.lastPresenceQuery || 0) < 1000) return;
    if (!Array.isArray(ids) || ids.length > 100) {
      this.send(ws, { t: "error", message: "連絡先の照会数が上限を超えています" });
      return;
    }
    ws.serializeAttachment({ ...attachment, lastPresenceQuery: now });
    const peers = [...new Set(ids.map(normalizedId).filter(id => id && id !== attachment.id))];
    const results = await Promise.all(peers.map(async id => {
      const stub = this.env.PEERS.get(this.env.PEERS.idFromName(id));
      const response = await stub.fetch(`https://peer.internal/presence?peerId=${encodeURIComponent(id)}`);
      return response.json();
    }));
    for (const result of results) this.send(ws, { t: "presence", ...result });
  }

  async forward(ws, sender, rawMessage) {
    const packet = sanitizeSignal(rawMessage, sender);
    if (!packet) {
      this.send(ws, { t: "error", message: "通話信号を検証できませんでした" });
      return;
    }
    if (packet.t === "offer") {
      const now = Date.now();
      if (now - this.callWindowAt > 60_000) {
        this.callWindowAt = now;
        this.callCount = 0;
      }
      this.callCount++;
      if (this.callCount > 10) {
        this.send(ws, { t: "error", message: "発信回数が多すぎます。しばらく待ってからお試しください" });
        return;
      }
    }

    const stub = this.env.PEERS.get(this.env.PEERS.idFromName(packet.to));
    const response = await stub.fetch(`https://peer.internal/relay?peerId=${encodeURIComponent(packet.to)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(packet)
    });
    const result = await response.json();
    if (!result.delivered) {
      this.send(ws, {
        t: "signal",
        message: {
          t: result.busy ? "busy" : "offline",
          from: packet.to,
          to: sender.id,
          cid: packet.cid,
          via: "remote"
        }
      });
    }
  }

  async relay(request) {
    let packet;
    try {
      packet = await request.json();
    } catch {
      return json({ delivered: false }, 400);
    }
    const targetId = normalizedId(new URL(request.url).searchParams.get("peerId"));
    if (!packet || normalizedId(packet.to) !== targetId) {
      return json({ delivered: false }, 400);
    }

    const sessions = this.authenticatedSockets();
    if (!sessions.length) return json({ delivered: false, offline: true });
    const available = sessions.filter(({ attachment }) => !attachment.busy);
    if (packet.t === "offer" && !available.length) {
      return json({ delivered: false, busy: true });
    }
    const recipients = packet.t === "offer" ? available.slice(0, 1) : sessions;
    const envelope = { t: "signal", message: packet };
    for (const { ws } of recipients) this.send(ws, envelope);
    return json({ delivered: true });
  }

  presence(request) {
    const sessions = this.authenticatedSockets();
    const id = normalizedId(new URL(request.url).searchParams.get("peerId"));
    if (!sessions.length) return { id, online: false, busy: false };
    const attachment = sessions[0].attachment;
    return {
      id,
      name: attachment.name,
      color: attachment.color,
      online: true,
      busy: sessions.every(({ attachment: item }) => item.busy)
    };
  }

  authenticatedSockets() {
    return this.ctx.getWebSockets()
      .map(ws => ({ ws, attachment: ws.deserializeAttachment() }))
      .filter(({ attachment }) => attachment?.authenticated);
  }

  send(ws, message) {
    try {
      ws.send(JSON.stringify(message));
    } catch (error) {
      console.error("Could not send signaling message", error);
    }
  }

  webSocketClose() {}

  webSocketError(ws, error) {
    console.error("Signaling socket error", error);
  }
}
