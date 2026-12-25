import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { randomBytes } from "node:crypto";
import { hash, verify } from "argon2";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { LoginLimit } from "./login-limit.js";
import type { prisma } from "./prisma.js";
import type { Prisma } from "./generated/prisma/client.js";

const groupSelect = {
  groupId: true, groupName: true, hostUserId: true,
  heldAt: true, expires: true, budget: true, meetAt: true, message: true,
  members: {
    orderBy: { user_id: "asc" },
    select: { user: { select: { id: true, username: true } } },
  },
} satisfies Prisma.GroupsSelect;

function groupResponse(group: Prisma.GroupsGetPayload<{ select: typeof groupSelect }>) {
  return {
    ...group,
    budget: Number(group.budget),
    members: group.members.map(({ user }) => user),
  };
}

const userId = z.int32().positive();
const dateTime = z.iso.datetime().transform(value => new Date(value));
const registration = z.object({
  groupName: z.string().trim().min(1),
  hostUserId: userId,
  members: z.array(userId),
  heldAt: dateTime,
  expires: dateTime,
  budget: z.int().positive(),
  meetAt: z.string().trim().min(1),
  message: z.string().max(100).optional(),
});

const loginCredentials = z.object({
  email: z.email(),
  password: z.string().regex(/^[a-zA-Z0-9]{1,10}$/),
});
const registerCredentials = z.object({
  username: z.string().min(1).max(20),
  email: z.email(),
  password: z.string().regex(/^[a-zA-Z0-9]{1,10}$/),
  profileImg: z.url(),
});
const messages = {
  400: "エラーが発生しました。入力値を確かめてください。パスワードは半角英数字１０文字以内です。",
  401: "メールアドレスもしくはパスワードが間違っています。",
  429: "ログイン回数が多いため、ロックされました。10分後に再度ログインしてください。",
  500: "エラーが発生しました。サポートにご連絡ください。",
};
const lifetime = 86400;

type Options = {
  groupDb?: Pick<typeof prisma, "user" | "groups">;
  findUser: (email: string) => Promise<{ id: number; password: string } | null>;
  findProfile: (id: number) => Promise<{ id: number; email: string } | null>;
  registerUser: (
    username: string,
    email: string,
    password: string,
    profileImg: string,
  ) => Promise<{ id: number; email: string } | null>;
  secret: string | undefined;
  now?: () => number;
};

export async function buildApp({
  groupDb,
  findUser,
  findProfile,
  registerUser,
  secret,
  now,
}: Options) {
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error(
      "JWT_SECRET に32バイト以上のランダムな署名鍵を設定してください",
    );
  }
  const key = Buffer.from(secret);
  const dummyHash = await hash(randomBytes(32));
  const limit = new LoginLimit(now);
  const app = Fastify({ bodyLimit: 16_384 });
  app.register(cookie);
  const timer = setInterval(() => limit.prune(), 60_000).unref();
  app.addHook("onClose", async () => {
    clearInterval(timer);
  });
  app.setErrorHandler((error, _request, reply) => {
    const status =
      error instanceof Error &&
      "statusCode" in error &&
      [400, 413, 415].includes(Number(error.statusCode))
        ? 400
        : 500;
    return reply.code(status).send({ error: messages[status] });
  });

  const validate = async (request: any, reply: any) => {
    const body = request.body as Record<string, unknown> | null;
    if (typeof body?.email === "string" && typeof body.password === "string") {
      const id = limit.fingerprint(request.ip, body.email, body.password);
      if (limit.locked(id))
        return reply.code(429).send({ error: messages[429] });
    }
  };

  app.post(
    "/user/register",
    {
      preValidation: validate,
    },
    async (request, reply) => {
      const input = registerCredentials.safeParse(request.body);
      if (!input.success) return reply.code(400).send({ error: messages[400] });

      const email = input.data.email;
      const password = await hash(input.data.password);
      const profileImg = input.data.profileImg;
      const username = input.data.username;

      try {
        await registerUser(username, email, password, profileImg);
        return reply.code(200).send();
      } catch (err: any) {
        if (err.code === "P2002") {
          return reply.code(401).send({ error: messages[401] });
        }
      }
    },
  );
  app.post(
    "/user/login",
    {
      preValidation: validate,
    },
    async (request, reply) => {
      const input = loginCredentials.safeParse(request.body);
      if (!input.success) return reply.code(400).send({ error: messages[400] });

      const { email, password } = input.data;
      const user = await findUser(email);
      const matches = await verify(user ? user.password : dummyHash, password);
      if (!user || !matches) {
        const id = limit.fingerprint(request.ip, email, password);
        const status = limit.failed(id) ? 429 : 401;
        return reply.code(status).send({ error: messages[status] });
      }

      const issued = Math.floor(Date.now() / 1000);
      const token = await new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(String(user.id))
        .setIssuedAt(issued)
        .setExpirationTime(issued + lifetime)
        .sign(key);
      return reply
        .setCookie("token", token, {
          httpOnly: true,
          secure: true,
          sameSite: "lax",
          path: "/",
          maxAge: lifetime,
        })
        .code(200)
        .send();
    },
  );
  async function currentUser(token?: string) {
    if (!token) return null;

    const verified = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      requiredClaims: ["sub", "exp"],
    }).catch(() => null);
    const id = Number(verified?.payload.sub);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return null;
    }
    return findProfile(id);
  }

  app.get("/user/find", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    return { id: user.id, email: user.email };
  });

  async function database() {
    return groupDb ?? (await import("./prisma.js")).prisma;
  }

  app.get("/group/members", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const db = await database();
    return db.user.findMany({
      where: { id: { not: user.id } },
      select: { id: true, username: true },
      orderBy: [{ username: "asc" }, { id: "asc" }],
    });
  });

  app.get("/group/membership", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const query = z.object({
      groupId: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(userId),
    }).safeParse(request.query);
    if (!query.success)
      return reply.code(400).send({ error: "グループIDを確認してください。" });
    const db = await database();
    const group = await db.groups.findUnique({
      where: { groupId: query.data.groupId },
      select: groupSelect,
    });
    if (!group || group.hostUserId !== user.id)
      return reply.code(403).send({ error: "幹事がログインユーザーと一致しません。" });
    return groupResponse(group);
  });

  app.post("/group/register", async (request, reply) => {
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const input = registration.safeParse(request.body);
    if (!input.success)
      return reply.code(400).send({ error: "グループの入力内容を確認してください。" });
    const { hostUserId, members, budget, message, ...details } = input.data;
    if (hostUserId !== user.id)
      return reply.code(403).send({ error: "幹事がログインユーザーと一致しません。" });
    if (details.expires <= new Date() || details.expires >= details.heldAt)
      return reply.code(400).send({ error: "投票締め切りは現在より後、開催日時より前に設定してください。" });

    const ids = [...new Set([user.id, ...members])];
    if (ids.length < 2)
      return reply.code(400).send({ error: "メンバーを選択してください。" });
    const db = await database();
    const count = await db.user.count({ where: { id: { in: ids } } });
    if (count !== ids.length)
      return reply.code(400).send({ error: "存在しないメンバーが含まれています。" });

    const joined_at = new Date();
    const group = await db.groups.create({
      select: groupSelect,
      data: {
        ...details,
        hostUserId: user.id,
        participant: ids.length,
        budget: String(budget),
        message: message ?? "",
        voteStatus: 0,
        members: {
          create: ids.map(user_id => ({
            user_id, joined_at, role: user_id === user.id ? "host" : "member",
          })),
        },
      },
    });
    return groupResponse(group);
  });

  app.post("/user/logout", async (_request, reply) => {
    return reply
      .clearCookie("token", {
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "lax",
      })
      .code(204)
      .send();
  });
  return app;
}
