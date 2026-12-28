import Fastify, { type FastifyRequest, type FastifyReply } from "fastify";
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
  groupDb?: Pick<
    typeof prisma,
    | "user"
    | "groups"
    | "vote"
    | "notification"
    | "restaurant"
    | "groupCandidate"
    | "$transaction"
  >;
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

  app.post("/users", async (request, reply) => {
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

  app.get("/groups", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const query = z.strictObject({ keyword: z.string().trim().optional() }).safeParse(request.query);
    if (!query.success)
      return reply.code(400).send({ error: "検索条件を確認してください。" });
    // Treat LIKE metacharacters as literal search text.
    const keyword = query.data.keyword?.replace(/[\\%_]/g, "\\$&");
    const db = await database();
    const host = await db.user.findUnique({
      where: { id: user.id },
      select: {
        belongsTo: {
          where: keyword ? { groupName: { contains: keyword, mode: "insensitive" } } : {},
          select: groupSelect,
          orderBy: [{ expires: "asc" }, { groupId: "asc" }],
        },
      },
    });
    if (!host) return reply.code(401).send();
    if (!host.belongsTo.length) return [];

    const votes = await db.vote.findMany({
      where: { group_id: { in: host.belongsTo.map((group) => group.groupId) } },
      select: { group_id: true, user_id: true },
    });
    const voters = new Map<number, Set<number>>();
    for (const vote of votes) {
      const ids = voters.get(vote.group_id) ?? new Set<number>();
      ids.add(vote.user_id);
      voters.set(vote.group_id, ids);
    }

    return host.belongsTo.map((group) => {
      const ids = voters.get(group.groupId);
      const count = group.members.filter(({ user }) =>
        ids?.has(user.id),
      ).length;
      const votingProgress =
        count === 0
          ? "none"
          : count === group.members.length
            ? "complete"
            : "inProgress";
      return { ...groupResponse(group), votingProgress };
    });
  });

  const queryId = z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(userId);
  const groupPath = z.object({ groupId: queryId });
  const denied = "幹事がログインユーザーと一致しません。";
  const clock = () => new Date(now?.() ?? Date.now());
  function statusOf(group: { voteStatus: number; expires: Date }) {
    if (group.voteStatus === 2) return 2;
    return group.voteStatus === 1 || group.expires <= clock() ? 1 : 0;
  }

  app.get("/groups/:groupId", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const path = groupPath.safeParse(request.params);
    if (!path.success)
      return reply.code(400).send({ error: "グループIDを確認してください。" });
    const { groupId } = path.data;
    const db = await database();
    const group = await db.groups.findUnique({
      where: { groupId },
      select: { ...groupSelect, voteStatus: true },
    });
    if (!group || !group.members.some((m) => m.user.id === user.id))
      return reply.code(403).send({ error: "グループに参加していません。" });
    const votes = await db.vote.findMany({
      where: { group_id: groupId },
      select: { user_id: true },
    });
    const voters = new Set(votes.map((v) => v.user_id));
    const members = group.members.map(({ user }) => ({
      ...user,
      hasVoted: voters.has(user.id),
    }));
    const count = members.filter((m) => m.hasVoted).length;
    const voteStatus = statusOf(group);
    const reminder =
      user.id !== group.hostUserId &&
      !voters.has(user.id) &&
      voteStatus === 0 &&
      !!(await db.notification.findFirst({
        where: {
          group_id: groupId,
          recipientId: user.id,
          actorId: group.hostUserId,
          is_read: false,
        },
        select: { id: true },
      }));
    return {
      ...groupResponse(group),
      members,
      voteStatus,
      reminder,
      votingProgress:
        count === 0
          ? "none"
          : count === members.length
            ? "complete"
            : "inProgress",
    };
  });

  app.get("/groups/:groupId/restaurants", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const path = groupPath.safeParse(request.params);
    const query = z.strictObject({
      after: queryId.optional(),
      limit: queryId.default(10),
    }).safeParse(request.query);
    if (!path.success || !query.success)
      return reply.code(400).send({ error: "取得条件を確認してください。" });
    const { groupId } = path.data;
    const { after, limit } = query.data;
    const db = await database();
    const group = await db.groups.findFirst({
      where: { groupId, members: { some: { user_id: user.id } } },
      select: { hostUserId: true },
    });
    if (!group) return reply.code(403).send();
    const rows = await db.groupCandidate.findMany({
      where: {
        group_id: groupId,
        added_by_user_id: group.hostUserId,
        id: { gt: after ?? 0 },
      },
      orderBy: { id: "asc" },
      take: limit + 1,
      select: { id: true, restaurant_id: true, memo: true, url: true },
    });
    const page = rows.slice(0, limit);
    const restaurants = await db.restaurant.findMany({
      where: { id: { in: page.map((item) => item.restaurant_id) } },
      select: {
        id: true,
        name: true,
        access: true,
        budget: true,
        stars: true,
        photos: { take: 1, select: { url: true } },
        genre: { select: { genre: { select: { name: true } } } },
      },
    });
    return {
      items: page.map((row) => ({
        ...row,
        restaurant: restaurants.find((r) => r.id === row.restaurant_id) ?? null,
      })),
      next: rows.length > limit ? page[limit - 1].id : null,
    };
  });

  const edit = registration
    .pick({
      heldAt: true,
      expires: true,
      meetAt: true,
      budget: true,
      message: true,
    })
    .partial()
    .strict()
    .refine(fields => Object.keys(fields).length > 0)
    .transform(fields => ({ ...fields, action: "edit" as const }));
  const addMember = z.strictObject({ memberId: userId })
    .transform(fields => ({ ...fields, action: "add" as const }));
  const voting = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("close") }),
    z.strictObject({ action: z.literal("reopen"), expires: dateTime.optional() }),
  ]);
  const notify = z.strictObject({
    groupId: userId, action: z.literal("notify"), memberId: userId,
  });
  type PathChange = z.infer<typeof edit> | z.infer<typeof addMember> | z.infer<typeof voting>;
  type Change = (PathChange & { groupId: number }) | z.infer<typeof notify>;

  async function changeGroup(actorId: number, input: Change) {
    const db = await database();
    const { groupId } = input;
    return db.$transaction(async (tx) => {
      // Lock before checking the current status so two hosts' tabs cannot race.
      await tx.$queryRaw`SELECT "groupId" FROM "Groups" WHERE "groupId" = ${groupId} AND "hostUserId" = ${actorId} FOR UPDATE`;
      const group = await tx.groups.findUnique({
        where: { groupId },
        select: { ...groupSelect, voteStatus: true },
      });
      if (!group || group.hostUserId !== actorId)
        return { code: 403, error: denied };
      const status = statusOf(group);
      const invalid = (error: string) => ({ code: 400, error });
      const conflict = {
        code: 409,
        error: "受付状態が変わりました。画面を更新してください。",
      };
      let data: Prisma.GroupsUpdateInput;
      switch (input.action) {
        case "edit": {
          const heldAt = input.heldAt ?? group.heldAt;
          const expires = input.expires ?? group.expires;
          if (
            expires >= heldAt ||
            (expires.getTime() !== group.expires.getTime() &&
              expires <= clock())
          )
            return invalid(
              "締め切りは現在より後、開催日時より前に設定してください。",
            );
          data = {
            heldAt,
            expires,
            budget: input.budget === undefined ? group.budget : String(input.budget),
            meetAt: input.meetAt ?? group.meetAt,
            message: input.message ?? group.message,
            voteStatus: status,
          };
          break;
        }
        case "close":
          if (status !== 0) return conflict;
          data = { voteStatus: 1 };
          break;
        case "reopen": {
          if (status !== 1) return conflict;
          const expired = group.expires <= clock();
          if (!expired && input.expires)
            return invalid("期限前は元の締め切り日時を使用してください。");
          const expires = expired ? input.expires : group.expires;
          if (!expires || expires <= clock() || expires >= group.heldAt)
            return invalid(
              "現在より後、開催日時より前の締め切りを指定してください。",
            );
          data = { voteStatus: 0, expires };
          break;
        }
        case "add": {
          if (status === 2) return conflict;
          if (
            group.members.some((m) => m.user.id === input.memberId) ||
            !(await tx.user.findUnique({
              where: { id: input.memberId },
              select: { id: true },
            }))
          )
            return invalid("追加できないユーザーです。");
          data = {
            participant: group.members.length + 1,
            members: {
              create: {
                user_id: input.memberId,
                role: "member",
                joined_at: clock(),
              },
            },
          };
          break;
        }
        case "notify": {
          if (status !== 0) return conflict;
          const recipientId = input.memberId;
          if (
            actorId === recipientId ||
            !group.members.some((m) => m.user.id === recipientId) ||
            (await tx.vote.findFirst({
              where: { group_id: groupId, user_id: recipientId },
            }))
          )
            return invalid("未投票のメンバーを指定してください。");
          const key = { group_id: groupId, actorId, recipientId };
          const values = { is_read: false, created_at: clock() };
          await tx.notification.upsert({
            where: { group_id_actorId_recipientId: key },
            create: { ...key, ...values },
            update: values,
          });
          return { code: 200, result: { sent: true } };
        }
      }
      if (input.action === "close" || input.action === "reopen") {
        const result = await tx.groups.update({
          where: { groupId }, data, select: { voteStatus: true, expires: true },
        });
        return { code: 200, result };
      }
      const saved = await tx.groups.update({
        where: { groupId },
        data,
        select: groupSelect,
      });
      return { code: 200, result: groupResponse(saved) };
    });
  }

  function changeHandler(schema: z.ZodType<PathChange> | typeof notify) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const user = await currentUser(request.cookies.token);
      if (!user) return reply.code(401).send();
      const body = schema.safeParse(request.body);
      if (!body.success)
        return reply.code(400).send({ error: "入力内容を確認してください。" });
      let change: Change;
      if (body.data.action === "notify") {
        change = body.data;
      } else {
        const path = groupPath.safeParse(request.params);
        if (!path.success)
          return reply.code(400).send({ error: "グループIDを確認してください。" });
        change = { ...body.data, groupId: path.data.groupId };
      }
      const result = await changeGroup(user.id, change);
      return reply.code(result.code).send("error" in result ? { error: result.error } : result.result);
    };
  }

  app.patch("/groups/:groupId", changeHandler(edit));
  app.post("/groups/:groupId/members", changeHandler(addMember));
  app.patch("/groups/:groupId/voting", changeHandler(voting));
  app.post("/group/membership/action", changeHandler(notify));

  app.post("/groups", async (request, reply) => {
    const user = await currentUser(request.cookies.token);
    if (!user) return reply.code(401).send();
    const input = registration.strict().safeParse(request.body);
    if (!input.success)
      return reply
        .code(400)
        .send({ error: "グループの入力内容を確認してください。" });
    const { members, budget, message, ...details } = input.data;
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
