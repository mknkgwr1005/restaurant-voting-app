import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { hash } from "argon2";
import { jwtVerify } from "jose";
import { buildApp } from "../dist/app.js";
import { LoginLimit } from "../dist/login-limit.js";

const secret = randomBytes(32).toString("hex");
const email = "login@example.com";
const password = "Abc0123456";
let app,
  queries = 0,
  now = 0;
before(async () => {
  const user = { id: 42, password: await hash(password) };
  app = await buildApp({
    secret,
    now: () => now,
    findProfile: async (id) => id === 42 ? { id, email } : null,
    findUser: async (value) => {
      queries++;
      if (value === "error@example.com") throw new Error("DB failure");
      return value === email ? user : null;
    },
  });
});
after(async () => app.close());

function login(payload, remoteAddress = "192.0.2.1") {
  return app.inject({
    method: "POST",
    url: "/user/login",
    remoteAddress,
    headers: { "content-type": "application/json" },
    payload,
  });
}

test("200: signed JWT only in the one-day secure cookie", async () => {
  const response = await login({ email, password });
  assert.equal(response.statusCode, 200);
  assert.equal(response.body, "");
  const [cookie] = response.cookies;
  assert.equal(cookie.name, "token");
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite.toLowerCase(), "lax");
  assert.equal(cookie.maxAge, 86400);
  assert.equal(cookie.path, "/");
  const { payload } = await jwtVerify(cookie.value, Buffer.from(secret), {
    algorithms: ["HS256"],
  });
  assert.equal(payload.sub, "42");
  assert.equal(payload.exp - payload.iat, 86400);
  assert.deepEqual(Object.keys(payload).sort(), ["exp", "iat", "sub"]);
});

test("400: invalid input and malformed JSON never reach the DB", async () => {
  const before = queries;
  for (const body of [
    "{",
    "null",
    {},
    { email },
    { password },
    { email: 1, password },
    { email: "bad", password },
    ...[null, 1, "", "12345678901", "あ", "a!"].map((password) => ({
      email,
      password,
    })),
  ]) {
    const response = await login(body);
    assert.equal(response.statusCode, 400);
    assert.equal(response.headers["set-cookie"], undefined);
    assert.equal(
      response.json().error,
      "エラーが発生しました。入力値を確かめてください。パスワードは半角英数字１０文字以内です。",
    );
  }
  assert.equal(queries, before);
});

test("401: identical errors for unknown email and incorrect password", async () => {
  for (const body of [
    { email, password: "wrong" },
    { email: "absent@example.com", password },
  ]) {
    const response = await login(body);
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), {
      error: "メールアドレスもしくはパスワードが間違っています。",
    });
    assert.equal(response.headers["set-cookie"], undefined);
  }
});

test("429: tenth failure locks this combination for exactly ten minutes", async () => {
  const input = { email, password: "bad" };
  for (let i = 1; i <= 10; i++) {
    const res = await login(input);
    assert.equal(res.statusCode, i === 10 ? 429 : 401);
  }
  const before = queries;
  now = 599999;
  const locked = await login(input);
  assert.equal(locked.statusCode, 429);
  assert.equal(locked.headers["set-cookie"], undefined);
  assert.equal(queries, before);
  assert.equal((await login(input, "192.0.2.2")).statusCode, 401);
  assert.equal((await login({ email, password })).statusCode, 200);
  assert.equal(
    (await login({ ...input, email: "other@example.com" })).statusCode,
    401,
  );
  now++;
  assert.equal((await login(input)).statusCode, 401);
});

test("sliding window excludes failures exactly 60 seconds old", () => {
  let time = 0;
  const limit = new LoginLimit(() => time);
  for (let i = 0; i < 9; i++) assert.equal(limit.failed("id"), false);
  time = 60000;
  assert.equal(limit.failed("id"), false);
  time += 60000;
  limit.prune();
  assert.equal(limit.locked("id"), false);
});

test("500: DB errors are not disclosed or counted as login failures", async () => {
  for (let i = 0; i < 11; i++) {
    const res = await login({ email: "error@example.com", password });
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.json(), {
      error: "エラーが発生しました。サポートにご連絡ください。",
    });
    assert.equal(res.headers["set-cookie"], undefined);
  }
});

test("startup rejects missing or short signing secrets", async () => {
  for (const secret of [undefined, "short"])
    await assert.rejects(buildApp({ secret }), /JWT_SECRET/);
});

test("session lookup and logout use the login cookie", async () => {
  const { cookies } = await login({ email, password });
  const session = { token: cookies[0].value };
  const me = await app.inject({ url: "/user/find", cookies: session });
  assert.equal(me.statusCode, 200);
  assert.deepEqual(me.json(), { id: 42, email });
  const logout = await app.inject({
    method: "POST", url: "/user/logout", cookies: session,
  });
  assert.equal(logout.statusCode, 204);
  assert.equal(logout.cookies[0].name, "token");
  assert.equal(logout.cookies[0].maxAge, 0);
  assert.equal(logout.cookies[0].path, "/");
});

test("missing or invalid cookies return 401", async () => {
  for (const cookies of [{}, { token: "invalid" }]) {
    const response = await app.inject({ url: "/user/find", cookies });
    assert.equal(response.statusCode, 401);
  }
});
