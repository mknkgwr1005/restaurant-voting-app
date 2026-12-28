import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { buildApp } from "../dist/app.js";

const path = "/groups";
const members = [1, 2, 3].map(id => ({ user: { id, username: "user" + id } }));
const rows = [7, 8, 9, 10, 11].map(groupId => ({
  groupId, hostUserId: 1, groupName: "夕食会" + groupId, members: groupId === 11 ? members.slice(0, 1) : members,
  expires: new Date(2030, 1, groupId), heldAt: new Date(2030, 2, 1),
  budget: "3000", meetAt: "駅前", message: "",
}));
let app, cookies;
before(async () => {
  const secret = randomBytes(32).toString("hex");
  cookies = { token: await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject("1").setExpirationTime("1h").sign(Buffer.from(secret)) };
  app = await buildApp({
    secret, findProfile: async id => ({ id, email: "host@example.org" }),
    groupDb: {
      user: { async findUnique({ where, select }) {
        assert.deepEqual(where, { id: 1 });
        assert.deepEqual(select.belongsTo.orderBy, [{ expires: "asc" }, { groupId: "asc" }]);
        if (select.belongsTo.where.groupName) {
          assert.deepEqual(select.belongsTo.where.groupName, { contains: "Dinner\\%\\_", mode: "insensitive" });
          return { belongsTo: [] };
        }
        return { belongsTo: rows };
      } },
      vote: { async findMany({ select, where }) {
        assert.deepEqual(select, { group_id: true, user_id: true });
        assert.deepEqual(where, { group_id: { in: [7, 8, 9, 10, 11] } });
        const votes = [
          [7, 99], // 非メンバー
          [8, 2], [8, 2], // 同一ユーザーは一度だけ数える
          [9, 2], [9, 3], // 幹事が未投票
          [10, 1], [10, 2], [10, 3],
          [11, 1], [12, 1],
        ];
        return votes.filter(([id]) => where.group_id.in.includes(id))
          .map(([group_id, user_id]) => ({ group_id, user_id }));
      } },
    },
  });
});
after(() => app.close());
const get = query => app.inject({ url: path + query, cookies });

test("uses the authenticated host and rejects duplicate or unsupported filters", async () => {
  assert.equal((await app.inject(path)).statusCode, 401);
  for (const q of ["?userId=2", "?keyword=x&keyword=y"])
    assert.equal((await get(q)).statusCode, 400);
  assert.deepEqual((await get("?keyword=%20Dinner%25_%20")).json(), []);
});
test("progress counts only current members within each group", async () => {
  const res = await get("");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["cache-control"], "no-store");
  const groups = res.json();
  assert.deepEqual(groups.map(g => [g.groupId, g.votingProgress]), [
    [7, "none"], [8, "inProgress"], [9, "inProgress"],
    [10, "complete"], [11, "complete"],
  ]);
  assert.deepEqual(groups[0].members, members.map(m => m.user));
  assert.equal(groups[0].budget, 3000);
});
test("empty result, deleted account and database failure", async () => {
  const secret = randomBytes(32).toString("hex");
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject("1").setExpirationTime("1h").sign(Buffer.from(secret));
  const results = [{ belongsTo: [] }, null];
  const server = await buildApp({
    secret, findProfile: async id => ({ id }),
    groupDb: { user: { async findUnique() {
      if (results.length) return results.shift();
      throw new Error("private");
    } } },
  });
  const request = () => server.inject({ url: path, cookies: { token } });
  try {
    assert.deepEqual((await request()).json(), []);
    assert.equal((await request()).statusCode, 401);
    const failure = await request();
    assert.equal(failure.statusCode, 500);
    assert.ok(!failure.body.includes("private"));
  } finally {
    await server.close();
  }
});
