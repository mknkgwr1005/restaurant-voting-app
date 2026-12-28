import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { buildApp } from "../dist/app.js";

let app, cookies, saved;
const future = hours => new Date(Date.now() + hours * 3600000).toISOString();
const group = {
  groupName: "食事会", members: [2, 3, 2, 1],
  heldAt: future(48), expires: future(24), budget: 3000, meetAt: "駅前",
};

before(async () => {
  const secret = randomBytes(32).toString("hex");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject("1").setExpirationTime("1h").sign(Buffer.from(secret));
  cookies = { token };
  app = await buildApp({
    secret,
    findProfile: async id => ({ id, email: "host@example.org" }),
    groupDb: {
      user: {
        findMany: async ({ where, select }) => {
          assert.deepEqual(where, { id: { not: 1 } });
          assert.deepEqual(select, { id: true, username: true });
          return [{ id: 2, username: "花子" }];
        },
        count: async ({ where }) => where.id.in.filter(id => id <= 3).length,
      },
      groups: { create: async ({ data }) => {
        if (data.message === "failure") throw new Error("private");
        saved = data;
        return {
          ...data, groupId: 7,
          members: data.members.create.map(({ user_id: id }) => ({
            user: { id, username: "user" + id },
          })),
        };
      } },
    },
  });
});
after(() => app.close());
const register = changes => app.inject({
  method: "POST", url: "/groups", cookies, payload: { ...group, ...changes },
});

test("authentication and host identity", async () => {
  assert.equal((await app.inject("/group/members")).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/groups", payload: group })).statusCode, 401);
  assert.equal((await register({ hostUserId: 2 })).statusCode, 400);
  assert.deepEqual((await app.inject({ url: "/group/members", cookies })).json(), [{ id: 2, username: "花子" }]);
});

test("invalid fields and nonexistent members prevent writes", async () => {
  saved = undefined;
  for (const input of [
    { members: [4] }, { members: [] }, { members: "2" }, { budget: "100" },
    { groupName: " " }, { meetAt: "" }, { message: "あ".repeat(101) },
    { expires: future(-1) }, { expires: group.heldAt }, { heldAt: "invalid" },
  ]) assert.equal((await register(input)).statusCode, 400);
  assert.equal(saved, undefined);
});

test("one nested write includes the host and each member once", async () => {
  const result = await register({});
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().groupId, 7);
  assert.equal(result.json().budget, 3000);
  assert.deepEqual(result.json().members.map(m => m.id), [1, 2, 3]);
  assert.equal(saved.hostUserId, 1);
  assert.equal(saved.budget, "3000");
  assert.equal(saved.participant, 3);
  assert.equal(saved.heldAt.toISOString(), group.heldAt);
  assert.deepEqual(saved.members.create.map(m => [m.user_id, m.role]),
    [[1, "host"], [2, "member"], [3, "member"]]);
});

test("DB failure is masked", async () => {
  const result = await register({ message: "failure" });
  assert.equal(result.statusCode, 500);
  assert.doesNotMatch(result.body, /private/);
});
