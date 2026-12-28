import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";
import { buildApp } from "../dist/app.js";

const secret = randomBytes(32).toString("hex");
const now = Date.parse("2030-03-01T00:00Z");
const base = "/group/membership";
const member = id => ({ user: { id, username: "user" + id } });
let app, group, votes, notifications;
const db = {
  $transaction: fn => fn(db),
  $queryRaw: async () => [],
  groups: {
    findUnique: async ({ where }) => where.groupId === group.groupId ? group : null,
    findFirst: async ({ where }) => group.members.some(m => m.user.id === where.members.some.user_id) ? group : null,
    update: async ({ data: { members, ...changes } }) => {
      if (members) group.members.push(member(members.create.user_id));
      Object.assign(group, changes);
      return group;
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

async function request(id, suffix, payload) {
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setSubject(String(id)).setExpirationTime("1h").sign(Buffer.from(secret));
  return app.inject({ url: base + suffix, cookies: { token }, method: payload ? "POST" : "GET", payload });
}
const detail = (id = 1) => request(id, "?groupId=7&detail=true");
const action = (action, fields = {}, id = 1) => request(id, "/action", { groupId: 7, action, ...fields });

test("only members see details and only the host can manage voting", async () => {
  assert.equal((await app.inject(base + "?groupId=7&detail=true")).statusCode, 401);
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
  const fields = { groupId: 7, heldAt: group.heldAt.toISOString(), expires: group.expires.toISOString(),
    budget: 4000, meetAt: "改札", message: "集合" };
  assert.equal((await request(2, "/edit", fields)).statusCode, 403);
  assert.equal((await request(1, "/edit", { ...fields, budget: 0 })).statusCode, 400);
  await action("close");
  assert.equal((await request(1, "/edit", fields)).json().budget, 4000);
  assert.equal(group.voteStatus, 1);
  assert.equal((await action("add", { memberId: 4 })).statusCode, 200);
  assert.equal(group.participant, 4);
  assert.equal((await action("add", { memberId: 4 })).statusCode, 400);
});

test("candidate pages require membership and use a stable cursor", async () => {
  const url = "/candidates?groupId=7";
  assert.equal((await request(4, url)).statusCode, 403);
  const first = (await request(2, url)).json();
  assert.equal(first.items[0].restaurant.name, "食堂");
  assert.equal(first.next, 10);
  const last = (await request(2, url + "&after=10")).json();
  assert.deepEqual(last.items.map(x => x.id), [11, 12]);
  assert.equal(last.next, null);
});
