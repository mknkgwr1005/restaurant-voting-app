import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { verify } from "argon2";
import sharp from "sharp";
import { buildApp } from "../dist/app.js";
import { profileStorage } from "../dist/storage.js";

const files = new Map();
let app, saved, png, failUpload = false;
before(async () => {
  png = await sharp({ create: { width: 100, height: 100, channels: 3, background: "red" } })
    .png().toBuffer();
  app = await buildApp({
    secret: randomBytes(32).toString("hex"),
    storage: {
      async upload(path, bytes) {
        if (failUpload) throw new Error("private");
        files.set(path, bytes);
      },
      async remove(path) { files.delete(path); },
    },
    async registerUser(username, email, hash, path) {
      if (username === "duplicate") throw { code: "P2002" };
      if (username === "failure") throw new Error("private");
      saved = { username, email, hash, path };
      return { id: 1, email };
    },
  });
});
after(() => app.close());

async function register(bytes = png, type = "image/png", username = "太郎") {
  const body = new FormData();
  if (bytes) body.append("profileImg", new Blob([bytes], { type }), "photo.png");
  body.append("username", username);
  body.append("email", "test@example.org");
  body.append("password", "Test123");
  const req = new Request("http://localhost/user/register", { method: "POST", body });
  return app.inject({
    method: "POST", url: "/user/register",
    headers: { "content-type": req.headers.get("content-type") },
    payload: Buffer.from(await req.arrayBuffer()),
  });
}

test("rejects missing, invalid, mismatched and oversized images before writing", async () => {
  assert.equal((await register(null)).statusCode, 400);
  assert.equal((await register(Buffer.from("invalid"))).statusCode, 400);
  assert.equal((await register(png, "image/jpeg")).statusCode, 400);
  assert.equal((await register(Buffer.alloc(5 * 1024 * 1024 + 2))).statusCode, 413);
  assert.equal(files.size, 0);
  assert.equal(saved, undefined);
});

test("storage failure prevents DB registration", async () => {
  failUpload = true;
  const res = await register();
  failUpload = false;
  assert.equal(res.statusCode, 503);
  assert.equal(saved, undefined);
});

test("duplicate and DB failure remove uploaded files", async () => {
  for (const [name, status] of [["duplicate", 401], ["failure", 500]]) {
    const res = await register(png, "image/png", name);
    assert.equal(res.statusCode, status);
    assert.doesNotMatch(res.body, /private/);
    assert.equal(files.size, 0);
  }
});

test("JPEG, PNG and WebP produce distinct stored paths and password hashes", async () => {
  for (const format of ["jpeg", "png", "webp"]) {
    const bytes = await sharp(png).toFormat(format).toBuffer();
    const res = await register(bytes, "image/" + format);
    assert.equal(res.statusCode, 200);
    assert.equal(saved.username, "太郎");
    assert.match(saved.path, /^[a-f0-9-]{36}\.webp$/);
    assert.equal((await sharp(files.get(saved.path)).metadata()).format, "webp");
    assert.ok(await verify(saved.hash, "Test123"));
  }
  assert.equal(files.size, 3);
});

test("Storage client creates a private bucket, uploads and removes the same path", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const path = new URL(url).pathname;
    requests.push([init.method, path]);
    assert.equal(new Headers(init.headers).get("apikey"), "sb_secret_test");
    if (init.method === "GET")
      return Response.json({ statusCode: "404", message: "Bucket not found" }, { status: 404 });
    if (path === "/storage/v1/bucket") assert.equal(JSON.parse(init.body).public, false);
    if (init.method === "DELETE") assert.deepEqual(JSON.parse(init.body).prefixes, ["test.webp"]);
    return Response.json({ Key: "profile-images/test.webp" });
  });
  const storage = profileStorage("https://example.invalid", "sb_secret_test");
  await storage.upload("test.webp", Buffer.from("test"));
  await storage.remove("test.webp");
  assert.deepEqual(requests, [
    ["GET", "/storage/v1/bucket/profile-images"],
    ["POST", "/storage/v1/bucket"],
    ["POST", "/storage/v1/object/profile-images/test.webp"],
    ["DELETE", "/storage/v1/object/profile-images"],
  ]);
});
