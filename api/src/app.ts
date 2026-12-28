import Fastify from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import { randomBytes, randomUUID } from "node:crypto";
import { imageLimit, prepareImage, type profileStorage } from "./storage.js";
import { hash, verify } from "argon2";
import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { LoginLimit } from "./login-limit.js";
import type { prisma } from "./prisma.js";
import type { Prisma } from "./generated/prisma/client.js";

const groupSelect = {
  groupId: true,
  groupName: true,
  hostUserId: true,
  heldAt: true,
  expires: true,
  budget: true,
  meetAt: true,
  message: true,
  members: {
    orderBy: { user_id: "asc" },
    select: { user: { select: { id: true, username: true } } },
  },
} satisfies Prisma.GroupsSelect;

function groupResponse(
  group: Prisma.GroupsGetPayload<{ select: typeof groupSelect }>,
) {
  return {
    ...group,
    budget: Number(group.budget),
    members: group.members.map(({ user }) => user),
  };
}

const userId = z.int32().positive();
const dateTime = z.iso.datetime().transform((value) => new Date(value));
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
const registerCredentials = z
  .object({
    username: z.string().trim().min(1).max(20),
    email: z.email(),
    password: z.string().regex(/^[a-zA-Z0-9]{1,10}$/),
  })
  .strict();
const messages = {
  400: "エラーが発生しました。入力値を確かめてください。パスワードは半角英数字１０文字以内です。",
  401: "メールアドレスもしくはパスワードが間違っています。",
  429: "ログイン回数が多いため、ロックされました。10分後に再度ログインしてください。",
  500: "エラーが発生しました。サポートにご連絡ください。",
};
const lifetime = 86400;

type Options = {
  storage?: ReturnType<typeof profileStorage>;
  groupDb?: Pick<typeof prisma, "user" | "groups" | "vote">;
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
  storage,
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
  app.register(multipart);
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

  app.post("/user/register", async (request, reply) => {
    const invalid = () =>
      reply
        .code(400)
        .send({ error: "入力内容とプロフィール画像を確認してください。" });
    if (!request.isMultipart()) return invalid();
    const fields: Record<string, unknown> = Object.create(null);
    let file: Buffer | undefined;
    let mime = "";
    try {
      const limits = {
        files: 1,
        fields: 3,
        parts: 4,
        fileSize: imageLimit + 1,
        fieldSize: 1024,
      };
      for await (const part of request.parts({ limits })) {
        if (part.type === "file") {
          if (part.fieldname !== "profileImg" || file) return invalid();
          file = await part.toBuffer();
          mime = part.mimetype;
          if (file.length > imageLimit || part.file.truncated)
            return reply
              .code(413)
              .send({ error: "画像は5MB以下にしてください。" });
        } else {
          if (part.valueTruncated || part.fieldnameTruncated) return invalid();
          fields[part.fieldname] = part.value;
        }
      }
    } catch (err) {
      if (err instanceof app.multipartErrors.RequestFileTooLargeError)
        return reply.code(413).send({ error: "画像は5MB以下にしてください。" });
      return invalid();
    }
    const input = registerCredentials.safeParse(fields);
    if (!input.success || !file) return invalid();
    const { email, password, username } = input.data;
    if (limit.locked(limit.fingerprint(request.ip, email, password)))
      return reply.code(429).send({ error: messages[429] });
    const image = await prepareImage(file, mime);
    if (!image) return invalid();
    if (!storage)
      return reply.code(503).send({ error: "画像保存の設定が必要です。" });
    const path = randomUUID() + ".webp";
    const passwordHash = await hash(password);
    try {
      await storage.upload(path, image);
    } catch {
      return reply.code(503).send({ error: "画像を保存できませんでした。" });
    }
    try {
      const user = await registerUser(username, email, passwordHash, path);
      if (!user) throw new Error("会員登録に失敗しました。");
      return reply.code(200).send();
    } catch (err) {
      try {
        await storage.remove(path);
      } catch {
        console.error("プロフィール画像の削除に失敗しました。", path);
      }
      if (err instanceof Object && "code" in err && err.code === "P2002")
        return reply
          .code(401)
          .send({ error: "このメールアドレスはすでに登録されています。" });
      throw err;
    }
  });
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

  app.get("/user/find/membership", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const query = z.object({
      userId: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(userId),
    }).safeParse(request.query);
    if (!query.success)
      return reply.code(400).send({ error: "ユーザーIDを確認してください。" });
    if (query.data.userId !== user.id)
      return reply.code(403).send({ error: "幹事がログインユーザーと一致しません。" });

    const db = await database();
    const host = await db.user.findUnique({
      where: { id: user.id },
      select: {
        belongsTo: {
          select: groupSelect,
          orderBy: [{ expires: "asc" }, { groupId: "asc" }],
        },
      },
    });
    if (!host) return reply.code(401).send();
    if (!host.belongsTo.length) return [];

    const votes = await db.vote.findMany({
      where: { group_id: { in: host.belongsTo.map(group => group.groupId) } },
      select: { group_id: true, user_id: true },
    });
    const voters = new Map<number, Set<number>>();
    for (const vote of votes) {
      const ids = voters.get(vote.group_id) ?? new Set<number>();
      ids.add(vote.user_id);
      voters.set(vote.group_id, ids);
    }

    return host.belongsTo.map(group => {
      const ids = voters.get(group.groupId);
      const count = group.members.filter(({ user }) => ids?.has(user.id)).length;
      const votingProgress = count === 0 ? "none"
        : count === group.members.length ? "complete" : "inProgress";
      return { ...groupResponse(group), votingProgress };
    });
  });

  app.get("/group/membership", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const query = z
      .object({
        groupId: z
          .string()
          .regex(/^[1-9]\d*$/)
          .transform(Number)
          .pipe(userId),
      })
      .safeParse(request.query);
    if (!query.success)
      return reply.code(400).send({ error: "グループIDを確認してください。" });
    const db = await database();
    const group = await db.groups.findUnique({
      where: { groupId: query.data.groupId },
      select: groupSelect,
    });
    if (!group || group.hostUserId !== user.id)
      return reply
        .code(403)
        .send({ error: "幹事がログインユーザーと一致しません。" });
    return groupResponse(group);
  });

  app.post("/group/register", async (request, reply) => {
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const input = registration.safeParse(request.body);
    if (!input.success)
      return reply
        .code(400)
        .send({ error: "グループの入力内容を確認してください。" });
    const { hostUserId, members, budget, message, ...details } = input.data;
    if (hostUserId !== user.id)
      return reply
        .code(403)
        .send({ error: "幹事がログインユーザーと一致しません。" });
    if (details.expires <= new Date() || details.expires >= details.heldAt)
      return reply.code(400).send({
        error: "投票締め切りは現在より後、開催日時より前に設定してください。",
      });

    const ids = [...new Set([user.id, ...members])];
    if (ids.length < 2)
      return reply.code(400).send({ error: "メンバーを選択してください。" });
    const db = await database();
    const count = await db.user.count({ where: { id: { in: ids } } });
    if (count !== ids.length)
      return reply
        .code(400)
        .send({ error: "存在しないメンバーが含まれています。" });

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
          create: ids.map((user_id) => ({
            user_id,
            joined_at,
            role: user_id === user.id ? "host" : "member",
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
