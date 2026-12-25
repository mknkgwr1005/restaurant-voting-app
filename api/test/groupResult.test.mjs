import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { buildApp } from "../dist/app.js";

let app, cookies;
const member = { id: 1, username: "幹事" };
const row = {
  groupId: 7, groupName: "夕食会", hostUserId: 1,
  members: [{ user: member }], budget: "3000", meetAt: "駅前", message: "",
  heldAt: new Date("2030-04-01T10:00Z"), expires: new Date("2030-03-30T10:00Z"),
};
before(async () => {
  const secret = randomBytes(32).toString("hex");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject("1").setExpirationTime("1h").sign(Buffer.from(secret));
  cookies = { token };
  app = await buildApp({
    secret, findProfile: async id => ({ id, email: "host@example.org" }),
    groupDb: { groups: { async findUnique({ where, select }) {
      assert.deepEqual(select.members.select.user.select, { id: true, username: true });
      if (where.groupId === 7) return row;
      if (where.groupId === 8) return { ...row, hostUserId: 2 };
      if (where.groupId === 9) throw new Error("private");
      return null;
    } } },
  });
});
after(() => app.close());
const get = query => app.inject({ url: "/group/membership" + query, cookies });

test("host can reload the saved result", async () => {
  const response = await get("?groupId=7");
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  assert.deepEqual(response.json(), {
    ...row, members: [member], budget: 3000,
    heldAt: row.heldAt.toISOString(), expires: row.expires.toISOString(),
  });
});
test("requires authentication and a single positive group ID", async () => {
  assert.equal((await app.inject("/group/membership?groupId=7")).statusCode, 401);
  for (const query of ["", "?groupId=0", "?groupId=1.5", "?groupId=7&groupId=8", "?groupId=2147483648"])
    assert.equal((await get(query)).statusCode, 400);
});
test("unavailable groups and private errors do not disclose data", async () => {
  const denied = await get("?groupId=8");
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.body, (await get("?groupId=10")).body);
  assert.doesNotMatch(denied.body, /夕食会/);
  const failure = await get("?groupId=9");
  assert.equal(failure.statusCode, 500);
  assert.doesNotMatch(failure.body, /private/);
});
