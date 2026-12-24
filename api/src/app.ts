import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { randomBytes } from "node:crypto";
import { hash, verify } from "argon2";
import { jwtVerify, SignJWT } from "jose";
import { input, z } from "zod";
import { LoginLimit } from "./login-limit.js";
import { prisma } from "./prisma.js";

const loginCredentials = z.object({
  email: z.email(),
  password: z.string().regex(/^[a-zA-Z0-9]{1,10}$/),
});
const registerCredentials = z.object({
  username: z.string(),
  email: z.email(),
  password: z.string().regex(/^[a-zA-Z0-9]{1,10}$/),
  profileImgUrl: z.string(),
});
const messages = {
  400: "エラーが発生しました。入力値を確かめてください。パスワードは半角英数字１０文字以内です。",
  401: "メールアドレスもしくはパスワードが間違っています。",
  429: "ログイン回数が多いため、ロックされました。10分後に再度ログインしてください。",
  500: "エラーが発生しました。サポートにご連絡ください。",
};
const lifetime = 86400;

type Options = {
  findUser: (email: string) => Promise<{ id: number; password: string } | null>;
  findProfile: (id: number) => Promise<{ id: number; email: string } | null>;
  secret: string | undefined;
  now?: () => number;
};

export async function buildApp({
  findUser,
  findProfile,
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
      const profileImg = input.data.profileImgUrl;
      const username = input.data.username;

      await prisma.user.create({
        data: {
          username,
          email,
          password,
          profileImg,
        },
      });
      return reply.code(200).send();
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
  app.get("/user/find", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    const token = request.cookies.token;
    if (!token) return reply.code(401).send();

    const verified = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      requiredClaims: ["sub", "exp"],
    }).catch(() => null);
    const id = Number(verified?.payload.sub);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return reply.code(401).send();
    }

    const user = await findProfile(id);
    if (!user) return reply.code(401).send();
    return { id: user.id, email: user.email };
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
