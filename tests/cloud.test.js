import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { handleHistory } from "../api/history.js";
import { combineHistory } from "../src/lib/history.js";

const owner = randomBytes(32).toString("base64url");
const viewer = randomBytes(32).toString("base64url");
process.env.HISTORY_OWNER_CODE = owner;
process.env.HISTORY_VIEW_KEY = viewer;

async function request({ method = "GET", body, headers, cookies, storage } = {}) {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.data = payload; },
  };
  await handleHistory({ method, body, cookies, headers: { "content-type": "application/json", ...headers } }, res, storage);
  assert.match(res.headers["Cache-Control"], /no-store/);
  assert.ok(!JSON.stringify(res).includes(owner));
  return res;
}

test("private by default; malformed or cross-site requests cannot change history", async () => {
  assert.equal((await request()).statusCode, 401);
  assert.equal((await request({ method: "PUT" })).statusCode, 401);
  assert.equal((await request({ method: "DELETE" })).statusCode, 405);
  const login = { method: "POST", body: { action: "connect", code: owner } };
  assert.equal((await request({ ...login, headers: { "sec-fetch-site": "cross-site" } })).statusCode, 403);
  assert.equal((await request({ ...login, headers: { "content-type": "text/plain" } })).statusCode, 415);
  assert.equal((await request({ method: "POST", body: { action: "connect", code: viewer } })).statusCode, 401);
});

test("owner can connect to an empty store; shared access never grants write privileges", async (t) => {
  const storage = { get: t.mock.fn(async () => null) };
  const login = await request({ method: "POST", body: { action: "connect", code: owner } });
  assert.equal(login.statusCode, 200);
  const cookie = login.headers["Set-Cookie"];
  assert.match(cookie, /HttpOnly; Secure; SameSite=Strict/);
  const [name, value] = cookie.split(";")[0].split("=");
  const cookies = { [name]: value };
  assert.equal((await request({ cookies: { [name]: "expired" } })).statusCode, 401);
  const connected = await request({ cookies, storage });
  assert.equal(connected.statusCode, 200);
  assert.deepEqual(connected.data, { documents: [], viewKey: viewer });
  assert.equal((await request({ method: "PUT", cookies, body: { changes: [] } })).statusCode, 400);
  const headers = { authorization: `Bearer ${viewer}` };
  assert.deepEqual((await request({ headers, storage })).data, { documents: [] });
  assert.equal((await request({ method: "PUT", headers, cookies })).statusCode, 403);
  assert.equal((await request({ headers: { authorization: "Bearer invalid" }, cookies })).statusCode, 403);
  assert.equal(storage.get.mock.callCount(), 2);
  for (const call of storage.get.mock.calls) {
    assert.deepEqual(call.arguments, ["history/v1.json", { access: "private", useCache: false }]);
  }
  const logout = await request({ method: "POST", body: { action: "disconnect" }, cookies });
  assert.match(logout.headers["Set-Cookie"], /Max-Age=0/);
});

test("an unavailable archive is not treated as empty", async (t) => {
  const storage = { get: t.mock.fn(async () => { throw new Error("Offline"); }) };
  const result = await request({ headers: { authorization: `Bearer ${viewer}` }, storage });
  assert.equal(storage.get.mock.callCount(), 1);
  assert.equal(result.statusCode, 503);
  assert.equal(result.data.documents, undefined);
});

test("empty archive requires an etag before it can be used", async () => {
  const headers = { authorization: `Bearer ${viewer}` };
  const storage = { get: async () => ({ stream: new Response("[]").body, blob: {} }) };
  assert.equal((await request({ headers, storage })).statusCode, 503);
  storage.get = async () => ({ stream: new Response("[]").body, blob: { etag: "version-1" } });
  assert.deepEqual((await request({ headers, storage })).data, { documents: [] });
});

test("merge distinguishes local changes from already synced versions by stable ID", () => {
  const local = [{ id: "a", savedAt: "2026-01-01" }, { id: "b", savedAt: "2026-03-01" }];
  const remote = [{ id: "a", savedAt: "2026-02-01" }, { id: "c", savedAt: "2026-02-01" }];
  const { documents, pending } = combineHistory(local, remote);
  assert.deepEqual(documents, [...remote, local[1]]);
  assert.deepEqual(pending, [local[1]]);
  assert.deepEqual(combineHistory(local, documents).pending, []);
});
