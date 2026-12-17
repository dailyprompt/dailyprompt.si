import {
  createCipheriv, createDecipheriv, createHmac, randomBytes,
} from "node:crypto";

const origin = "https://dailyprompt.si";
const tokenLifetime = 24 * 60 * 60 * 1_000;
const windowMs = 15 * 60 * 1_000;
const maxBytes = 2_048;

function settings() {
  const key = process.env.RESEND_API_KEY?.trim();
  const segment = process.env.RESEND_SEGMENT_ID?.trim();
  const from = process.env.NEWSLETTER_FROM?.trim();
  const secret = process.env.SUBSCRIPTION_SECRET?.trim();
  if (!key || !segment || !from || !secret || secret.length < 32) return null;
  return { key, segment, from, secret };
}
type Settings = NonNullable<ReturnType<typeof settings>>;

// Keep unconfigured deployments from inviting readers into a broken form.
export function subscriptionsReady() {
  return Boolean(settings());
}

function reply(status = 200, error?: string) {
  return Response.json(error ? { error } : { ok: true }, {
    status, headers: { "Cache-Control": "no-store" },
  });
}

function address(input: unknown) {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  const [local, domain, extra] = email.split("@");
  if (!local || !domain || extra !== undefined || email.length > 254 || local.length > 64) return null;
  if (!/^[a-z0-9.!#$%&'*+/=?^_~-]+$/.test(local) ||
      local.startsWith(".") || local.endsWith(".") || local.includes("..")) return null;
  if (!domain.includes(".") || !domain.split(".").every(
    part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)
  )) return null;
  return email;
}

// Reject oversized streams even when the request has no Content-Length.
async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBytes || !request.body) return null;
  const reader = request.body.getReader();
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof data !== "object" || !data || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

// A small per-instance burst limit complements Resend's cross-instance email
// deduplication. The Vercel edge supplies the client address.
const attempts = new Map<string, number>();
let windowStart = 0;
function withinBudget(request: Request, cfg: Settings, now: number) {
  if (now - windowStart >= windowMs) {
    attempts.clear();
    windowStart = now;
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const hash = createHmac("sha256", cfg.secret).update("ip:" + ip).digest("hex");
  const n = attempts.get(hash) ?? 0;
  if (n >= 10 || (!n && attempts.size >= 10_000)) return false;
  attempts.set(hash, n + 1);
  return true;
}

// An authenticated, encrypted invitation is scoped to this mailing list.
// No pending address is added to Resend Contacts before the deliberate POST.
function encryptionKey({ segment, secret }: Settings) {
  return createHmac("sha256", secret).update("subscription:v1:" + segment).digest();
}

function issueToken(email: string, cfg: Settings, now: number) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(cfg), iv);
  const ciphertext = cipher.update(JSON.stringify([email, now]), "utf8");
  return Buffer.concat([iv, ciphertext, cipher.final(), cipher.getAuthTag()]).toString("base64url");
}

function verifiedAddress(token: unknown, cfg: Settings, now: number) {
  if (typeof token !== "string" || !/^[\w-]{50,512}$/.test(token)) return null;
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.toString("base64url") !== token) return null;
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(cfg), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(-16));
    const plain = Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
    const [email, sent] = JSON.parse(plain.toString("utf8"));
    if (!Number.isSafeInteger(sent) || sent > now || now - sent >= tokenLifetime) return null;
    return address(email);
  } catch {
    return null;
  }
}

function resend(cfg: Settings, path: string, method: string, body?: object, dedup?: string) {
  return fetch("https://api.resend.com" + path, {
    method,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
    headers: {
      Authorization: "Bearer " + cfg.key,
      "User-Agent": "daily-prompt/1.0",
      "Content-Type": "application/json",
      ...(dedup && { "Idempotency-Key": dedup }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function sendInvitation(email: string, cfg: Settings, now: number) {
  // The browser never sends the URL fragment in the initial GET.
  const url = origin + "/confirm#" + issueToken(email, cfg, now);
  const key = createHmac("sha256", cfg.secret)
    .update(JSON.stringify(["confirm", cfg.segment, email, Math.floor(now / windowMs)]))
    .digest("hex");
  const copy = "Confirm your address to receive The Daily Prompt on weekday mornings, including Friday’s review.";
  const note = "This link expires in 24 hours. If you didn’t ask to subscribe, you can ignore this email.";
  const result = await resend(cfg, "/emails", "POST", {
    from: cfg.from, to: [email], subject: "Confirm your Daily Prompt subscription",
    text: [copy, "Confirm your subscription", url, note].join("\n\n"),
    html: '<div style="font:17px/1.6 Georgia,serif;color:#111;max-width:540px;margin:30px auto">' +
      '<h1 style="font-size:32px;border-bottom:4px double;padding-bottom:12px">The Daily Prompt</h1>' +
      "<p>" + copy + '</p><p><a href="' + url +
      '" style="display:inline-block;padding:12px 22px;background:#111;color:#fff;text-decoration:none">' +
      'Confirm your subscription</a></p><p style="font-size:14px">' + note + "</p></div>",
  }, "daily-prompt-signup/" + key);
  if (result.ok) return true;
  // A second request has a fresh IV, so Resend reports a changed payload
  // for the same recipient and 15-minute window rather than sending again.
  return result.status === 409 && (await result.json()).name === "invalid_idempotent_request";
}

async function joinSegment(email: string, cfg: Settings) {
  const existing = await resend(cfg, "/contacts/" + encodeURIComponent(email), "GET");
  if (existing.status === 404) {
    const created = await resend(cfg, "/contacts", "POST", {
      email, segments: [{ id: cfg.segment }],
    });
    if (created.ok) return reply();
    throw Error("Contact creation failed");
  }
  if (!existing.ok) throw Error("Contact lookup failed");
  const contact = await existing.json();
  if (contact.unsubscribed === true) {
    return reply(409, "This address previously opted out. We kept its email preferences unchanged.");
  }
  if (contact.unsubscribed !== false || typeof contact.id !== "string" || !contact.id) {
    throw Error("Invalid contact");
  }
  // Never PATCH an existing contact's global opt-out, including on replay.
  const path = "/contacts/" + encodeURIComponent(contact.id) + "/segments";
  const added = await resend(cfg, path + "/" + encodeURIComponent(cfg.segment), "POST");
  if (added.ok) return reply();
  if (added.status === 409 || added.status === 422) {
    const membership = await resend(cfg, path, "GET");
    if (membership.ok && (await membership.json()).data.some((s: { id: string }) => s.id === cfg.segment)) {
      return reply();
    }
  }
  throw Error("Segment update failed");
}

async function handle(request: Request, confirming: boolean) {
  if (request.method !== "POST") return reply(405, "Use the subscription form.");
  if (request.headers.get("origin") !== origin ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return reply(403, "Please use the form on dailyprompt.si.");
  }
  const body = await readBody(request);
  if (!body) return reply(400, "Invalid request.");
  if (!confirming && body.company) return reply();
  const cfg = settings();
  if (!cfg) return reply(503, "Subscriptions are temporarily unavailable. Please try again later.");
  const now = Date.now();
  try {
    if (confirming) {
      const email = verifiedAddress(body.token, cfg, now);
      if (!email) return reply(400, "This confirmation link is invalid or expired. Request a new one below.");
      return await joinSegment(email, cfg);
    }
    const email = address(body.email);
    if (!email) return reply(400, "Please enter a valid email address.");
    if (!withinBudget(request, cfg, now)) return reply(429, "Too many attempts. Please try again in 15 minutes.");
    if (await sendInvitation(email, cfg, now)) return reply();
  } catch {
    // Never expose provider errors, request bodies, addresses or tokens.
  }
  return reply(503, confirming
    ? "We couldn’t confirm your subscription yet. Please try this link again in a few minutes."
    : "We couldn’t send a confirmation right now. Please try again in a few minutes.");
}

export function requestSubscription(request: Request) {
  return handle(request, false);
}

export function confirmSubscription(request: Request) {
  return handle(request, true);
}
