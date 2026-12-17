// node --experimental-strip-types --test tests/subscriptions.mjs
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { confirmSubscription, requestSubscription } from "../src/lib/subscriptions.ts";

const origin = "https://dailyprompt.si";
const email = "reader+test@example.com";
let calls, responses, ip = 0;
beforeEach(t => {
  calls = [];
  responses = [];
  ip++;
  Object.assign(process.env, {
    RESEND_API_KEY: "re_fake",
    RESEND_SEGMENT_ID: "test-segment",
    NEWSLETTER_FROM: "The Daily Prompt <brief@send.dailyprompt.si>",
    SUBSCRIPTION_SECRET: "0123456789abcdef".repeat(3),
  });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, ...options });
    const [status, body] = responses.shift() || [200, { id: "ok" }];
    return Response.json(body, { status });
  });
});

function request(body, headers = {}) {
  return new Request(origin + "/api/subscribe", {
    method: "POST",
    headers: { origin, "content-type":"application/json", "x-forwarded-for":"192.0.2." + ip, ...headers },
    body: JSON.stringify(body),
  });
}
const confirm = token => confirmSubscription(request({ token }));
async function invitation() {
  const res = await requestSubscription(request({ email: email.toUpperCase(), company: "" }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok:true });
  const body = JSON.parse(calls.at(-1).body);
  assert.deepEqual(body.to, [email]);
  const url = body.text.split("\n\n")[2];
  assert.ok(url.startsWith(origin + "/confirm#"));
  assert.ok(body.html.includes(url));
  assert.ok(!url.includes(email));
  return url.split("#")[1];
}

test("the invitation does not subscribe anyone until an explicit POST", async () => {
  const token = await invitation();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal((await confirmSubscription(new Request(origin + "/confirm#" + token))).status, 405);
  assert.equal(calls.length, 1);
  responses.push([404, { name: "not_found" }]);
  assert.equal((await confirm(token)).status, 200);
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[1].url, "https://api.resend.com/contacts/reader%2Btest%40example.com");
  assert.equal(calls[2].url, "https://api.resend.com/contacts");
  assert.deepEqual(JSON.parse(calls[2].body), { email, segments: [{ id: "test-segment" }] });
});

test("expired, tampered and wrong-segment invitations never write to contacts", async t => {
  const now = Date.now();
  t.mock.method(Date,"now",()=>now);
  const token = await invitation();
  assert.equal((await confirm(token.slice(0,-6)+"foobar")).status, 400);
  process.env.RESEND_SEGMENT_ID = "wrong";
  assert.equal((await confirm(token)).status, 400);
  process.env.RESEND_SEGMENT_ID = "test-segment";
  Date.now.mock.mockImplementation(()=>now+86400000);
  assert.equal((await confirm(token)).status, 400);
  assert.equal(calls.length, 1);
});

test("existing contacts join only the segment and replay cannot undo a global opt-out", async () => {
  const token = await invitation();
  responses.push([200, { id:"abc", unsubscribed:false }]);
  assert.equal((await confirm(token)).status, 200);
  assert.equal(calls.at(-1).url, "https://api.resend.com/contacts/abc/segments/test-segment");
  responses.push([200, { id:"abc", unsubscribed:true }]);
  assert.equal((await confirm(token)).status, 409);
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1).method, "GET");
});

test("the same email gets a stable provider deduplication key and per-instance burst limit", async t => {
  const now = Date.now();
  t.mock.method(Date, "now", ()=>now);
  await invitation();
  responses.push([409, { name:"invalid_idempotent_request" }]);
  await invitation();
  assert.equal(calls[0].headers["Idempotency-Key"], calls[1].headers["Idempotency-Key"]);
  for (let i=0;i<8;i++) await invitation();
  assert.equal((await requestSubscription(request({ email }))).status, 429);
  assert.equal(calls.length, 10);
});

test("reject malformed and oversized input, cross-origin requests and missing credentials", async () => {
  for (const value of ["a..b@example.com","a@b","a@b.c\nX: evil",email+","+email,42,"x".repeat(3000)]) {
    assert.equal((await requestSubscription(request({ email:value }))).status, 400);
  }
  assert.equal((await requestSubscription(request({ email }, { origin:"https://example.com" }))).status, 403);
  assert.equal((await requestSubscription(request({ email, company:"spam" }))).status, 200);
  delete process.env.RESEND_API_KEY;
  assert.equal((await requestSubscription(request({ email }))).status, 503);
  assert.equal(calls.length,0);
});

test("provider errors are never reflected or treated as confirmation", async () => {
  const token = await invitation();
  responses.push([429, { error:email }]);
  const result = await confirm(token);
  assert.equal(result.status,503);
  assert.ok(!(await result.text()).includes(email));
  assert.equal(calls.length,2);
});
