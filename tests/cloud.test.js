import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { handleHistory } from "../api/history.js";
import { combineHistory } from "../src/lib/history.js";

const owner = randomBytes(32).toString("base64url");
process.env.HISTORY_OWNER_CODE = owner;
delete process.env.HISTORY_VIEW_KEY;

async function request({ method = "GET", body, headers, cookies, storage } = {}) {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.data = payload; },
  };
  await handleHistory({ method, body, cookies, headers: { "content-type": "application/json", ...headers } }, res, storage);
  assert.match(res.headers["Cache-Control"], /no-store/);
  assert.match(res.headers["X-Robots-Tag"], /noindex/);
  assert.ok(!JSON.stringify(res).includes(owner));
  return res;
}

test("public history needs no credentials, even without publishing configured", async () => {
  const storage = { get: async () => null };
  delete process.env.HISTORY_OWNER_CODE;
  try {
    const publicRead = await request({ storage });
    assert.equal(publicRead.statusCode, 200);
    assert.deepEqual(publicRead.data, { documents: [] });
    assert.equal(publicRead.headers["Set-Cookie"], undefined);
    assert.equal((await request({ method: "PUT" })).statusCode, 503);
  } finally {
    process.env.HISTORY_OWNER_CODE = owner;
  }
});

test("public reads do not allow anonymous or cross-site changes", async () => {
  assert.equal((await request({ method: "PUT" })).statusCode, 401);
  assert.equal((await request({ method: "DELETE" })).statusCode, 405);
  const login = { method: "POST", body: { action: "connect", code: owner } };
  assert.equal((await request({ ...login, headers: { "sec-fetch-site": "cross-site" } })).statusCode, 403);
  assert.equal((await request({ ...login, headers: { "content-type": "text/plain" } })).statusCode, 415);
  assert.equal((await request({ method: "POST", body: { action: "connect", code: "invalid" } })).statusCode, 401);
});

test("only a valid publishing session permits changes; old share links are read-only", async (t) => {
  const storage = { get: t.mock.fn(async () => null) };
  const login = await request({ method: "POST", body: { action: "connect", code: owner } });
  assert.equal(login.statusCode, 200);
  const cookie = login.headers["Set-Cookie"];
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  const [name, value] = cookie.split(";")[0].split("=");
  const cookies = { [name]: value };
  const expired = { [name]: "expired" };
  assert.deepEqual((await request({ cookies: expired, storage })).data, { documents: [] });
  assert.equal((await request({ method: "PUT", cookies: expired })).statusCode, 401);
  assert.deepEqual((await request({ storage })).data, { documents: [] });
  const connected = await request({ cookies, storage });
  assert.equal(connected.statusCode, 200);
  assert.deepEqual(connected.data, { documents: [], canPublish: true });
  assert.equal((await request({ method: "PUT", cookies, body: { changes: [] } })).statusCode, 400);
  const headers = { authorization: "Bearer previous-link" };
  assert.deepEqual((await request({ headers, cookies, storage })).data, { documents: [] });
  assert.equal((await request({ method: "PUT", headers, cookies })).statusCode, 403);
  assert.equal(storage.get.mock.callCount(), 4);
  for (const call of storage.get.mock.calls) {
    assert.deepEqual(call.arguments, ["history/v1.json", { access: "private", useCache: false }]);
  }
  const logout = await request({ method: "POST", body: { action: "disconnect" }, cookies });
  assert.match(logout.headers["Set-Cookie"], /Max-Age=0/);
});

test("an unavailable archive is not treated as empty", async (t) => {
  const storage = { get: t.mock.fn(async () => { throw new Error("Offline"); }) };
  const result = await request({ storage });
  assert.equal(storage.get.mock.callCount(), 1);
  assert.equal(result.statusCode, 503);
  assert.equal(result.data.documents, undefined);
});

test("empty archive requires an etag before it can be used", async () => {
  const storage = { get: async () => ({ stream: new Response("[]").body, blob: {} }) };
  assert.equal((await request({ storage })).statusCode, 503);
  storage.get = async () => ({ stream: new Response("[]").body, blob: { etag: "version-1" } });
  assert.deepEqual((await request({ storage })).data, { documents: [] });
});

test("Recents displays the latest version of each ID only once, without modifying either source", () => {
  const local = [{ id: "a", savedAt: "2026-01-01" }, { id: "b", savedAt: "2026-03-01" }];
  const remote = [{ id: "a", savedAt: "2026-02-01" }, { id: "b", savedAt: "2026-02-01" }, { id: "c", savedAt: "2026-02-01" }];
  const before = structuredClone({ local, remote });
  assert.deepEqual(combineHistory(local, remote), [remote[0], local[1], remote[2]]);
  assert.deepEqual({ local, remote }, before);
});
