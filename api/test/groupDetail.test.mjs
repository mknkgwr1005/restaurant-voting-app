import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { buildApp } from "../dist/app.js";

const secret = randomBytes(32).toString("hex");
const now = Date.parse("2030-03-01T00:00Z");
const base = "/groups/7";
const member = id => ({ user: { id, username: "user" + id } });
let app, group, votes, notifications;
const db = {
  $transaction: fn => fn(db),
  $queryRaw: async () => [],
  groups: {
    findUnique: async ({ where }) => where.groupId === group.groupId ? group : null,
    findFirst: async ({ where }) => group.members.some(m => m.user.id === where.members.some.user_id) ? group : null,
    update: async ({ data: { members, ...changes }, select }) => {
      if (members) group.members.push(member(members.create.user_id));
      Object.assign(group, changes);
      return select.voteStatus ? { voteStatus: group.voteStatus, expires: group.expires } : group;
    },
  },
  vote: {
    findMany: async () => votes,
    findFirst: async ({ where }) => votes.find(v => v.user_id === where.user_id),
  },
  user: { findUnique: async ({ where }) => where.id <= 4 ? member(where.id).user : null },
  notification: {
    upsert: async ({ create }) => notifications.set(create.recipientId, create),
    findFirst: async ({ where }) => notifications.get(where.recipientId),
  },
  groupCandidate: {
    findMany: async ({ where, take }) => Array.from({ length: 12 }, (_, i) => ({
      id: i + 1, restaurant_id: 42,
    })).filter(row => row.id > where.id.gt).slice(0, take),
  },
  restaurant: { findMany: async () => [{ id: 42, name: "食堂" }] },
};
before(async () => {
  app = await buildApp({ secret, groupDb: db, now: () => now, findProfile: async id => ({ id }) });
});
after(() => app.close());
beforeEach(() => {
  group = {
    groupId: 7, hostUserId: 1, voteStatus: 0, groupName: "夕食",
    members: [1, 2, 3].map(member), heldAt: new Date(now + 86400000),
    expires: new Date(now + 3600000), budget: "3000", meetAt: "駅前", message: "",
  };
  votes = [];
  notifications = new Map();
});

async function request(id, url, payload, method = payload ? "PATCH" : "GET") {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject(String(id)).setExpirationTime("1h").sign(Buffer.from(secret));
  return app.inject({ url, cookies: { token }, method, payload });
}
const detail = (id = 1) => request(id, base);
function action(action, fields = {}, id = 1) {
  if (action === "notify")
    return request(id, "/group/membership/action", { groupId: 7, action, ...fields }, "POST");
  if (action === "add") return request(id, base + "/members", fields, "POST");
  return request(id, base + "/voting", { action, ...fields });
}

test("PATCH preserves omitted fields and rejects empty, extra and conflicting fields", async () => {
  const result = await request(1, base, { budget: 6000 });
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().budget, 6000);
  assert.equal(result.json().meetAt, "駅前");
  for (const fields of [{}, { groupId: 8 }, { hostUserId: 3 }, { expires: group.heldAt.toISOString() }])
    assert.equal((await request(1, base, fields)).statusCode, 400);
  assert.equal((await request(1, "/groups/0", { budget: 500 })).statusCode, 400);
  const close = await action("close");
  assert.deepEqual(close.json(), { voteStatus: 1, expires: group.expires.toISOString() });
  assert.equal((await action("reopen", { expires: group.expires.toISOString() })).statusCode, 400);
});

test("only members see details and only the host can manage voting", async () => {
  assert.equal((await app.inject(base)).statusCode, 401);
  assert.equal((await detail(4)).statusCode, 403);
  assert.equal((await detail(2)).statusCode, 200);
  assert.equal((await action("close", {}, 2)).statusCode, 403);
  assert.equal((await action("change")).statusCode, 400);
});

test("closing and reopening before expiry preserve votes and the deadline", async () => {
  votes = [1, 2, 3].map(user_id => ({ user_id }));
  const original = group.expires;
  assert.equal((await detail()).json().votingProgress, "complete");
  assert.equal((await action("close")).statusCode, 200);
  assert.equal((await detail()).json().voteStatus, 1);
  assert.equal((await action("close")).statusCode, 409);
  assert.equal((await action("reopen")).statusCode, 200);
  assert.equal(group.expires, original);
  assert.equal((await detail()).json().votingProgress, "complete");
});

test("expired groups require a new future deadline before the event; decided groups cannot reopen", async () => {
  group.expires = new Date(now);
  assert.equal((await detail()).json().voteStatus, 1);
  assert.equal((await action("reopen")).statusCode, 400);
  for (const date of [now, now + 86400000])
    assert.equal((await action("reopen", { expires: new Date(date).toISOString() })).statusCode, 400);
  assert.equal((await detail()).json().voteStatus, 1);
  assert.equal((await action("reopen", { expires: new Date(now + 60000).toISOString() })).statusCode, 200);
  assert.equal((await detail()).json().voteStatus, 0);
  group.voteStatus = 2;
  assert.equal((await action("reopen")).statusCode, 409);
});

test("reminders reach only eligible recipients while voting is open", async () => {
  for (const memberId of [1, 4]) assert.equal((await action("notify", { memberId })).statusCode, 400);
  assert.equal((await action("notify", { memberId: 2 })).statusCode, 200);
  assert.equal((await detail(2)).json().reminder, true);
  assert.equal((await detail(3)).json().reminder, false);
  votes.push({ user_id: 2 });
  assert.equal((await detail(2)).json().reminder, false);
  assert.equal((await action("notify", { memberId: 2 })).statusCode, 400);
  await action("close");
  assert.equal((await action("notify", { memberId: 3 })).statusCode, 409);
});

test("edits preserve closure and membership additions update the count", async () => {
  const fields = { heldAt: group.heldAt.toISOString(), expires: group.expires.toISOString(),
    budget: 4000, meetAt: "改札", message: "集合" };
  assert.equal((await request(2, base, fields)).statusCode, 403);
  assert.equal((await request(1, base, { ...fields, budget: 0 })).statusCode, 400);
  await action("close");
  assert.equal((await request(1, base, fields)).json().budget, 4000);
  assert.equal(group.voteStatus, 1);
  assert.equal((await action("add", { memberId: 4 })).statusCode, 200);
  assert.equal(group.participant, 4);
  assert.equal((await action("add", { memberId: 4 })).statusCode, 400);
});

test("candidate pages require membership and use a stable cursor", async () => {
  const url = base + "/restaurants";
  assert.equal((await request(1, url + "?limit=0")).statusCode, 400);
  assert.equal((await request(1, url + "?limit=2&limit=3")).statusCode, 400);
  assert.equal((await request(1, url + "?limit=3")).json().next, 3);
  assert.equal((await request(4, url)).statusCode, 403);
  const first = (await request(2, url)).json();
  assert.equal(first.items[0].restaurant.name, "食堂");
  assert.equal(first.next, 10);
  const last = (await request(2, url + "?after=10")).json();
  assert.deepEqual(last.items.map(x => x.id), [11, 12]);
  assert.equal(last.next, null);
});
