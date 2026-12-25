import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parse } from "dotenv";
import { verify } from "argon2";
import sharp from "sharp";
import { prisma } from "../dist/prisma.js";

const names = [
  "佐藤 葵", "田中 陽太", "鈴木 美咲", "高橋 蓮", "伊藤 結衣",
  "渡辺 悠斗", "山本 凛", "中村 翔", "小林 杏", "加藤 大和",
  "吉田 紬", "山田 湊", "佐々木 澪", "松本 樹", "井上 さくら",
  "木村 颯太", "林 結月", "斎藤 海斗", "清水 楓", "山口 陽菜",
];
const users = names.map((username, index) => ({
  username, email: "test" + String(index + 1).padStart(2, "0") + "@example.com",
}));

function testPassword() {
  const path = new URL("../.env.seed", import.meta.url);
  if (existsSync(path)) {
    const password = parse(readFileSync(path)).TEST_USER_PASSWORD;
    if (!/^[A-Za-z0-9]{10}$/.test(password ?? "")) throw new Error("invalid seed password");
    return password;
  }
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const password = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join("");
  writeFileSync(path, "TEST_USER_PASSWORD=" + password + "\n", { flag: "wx", mode: 0o600 });
  return password;
}

async function avatar(index: number) {
  const color = ["#af4942", "#226f73", "#605299", "#426940", "#945421"][index % 5];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">
    <rect width="160" height="160" fill="${color}"/>
    <text x="80" y="103" text-anchor="middle" fill="white" font-family="sans-serif"
      font-size="68" font-weight="bold">${String(index + 1).padStart(2, "0")}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function seed() {
  const client = parse(readFileSync(new URL("../../client/.env", import.meta.url)));
  const origin = new URL(client.VITE_API_URL).origin;
  if (origin !== "https://restaurant-voting-app.onrender.com") {
    throw new Error("unexpected API");
  }
  const existing = await prisma.user.findMany({
    where: { email: { in: users.map(user => user.email), mode: "insensitive" } },
    select: { email: true },
  });
  const skip = new Set(existing.map(user => user.email.toLowerCase()));
  if (skip.size === users.length) {
    console.log("全件登録済み。変更なし。");
    return;
  }
  const password = testPassword();
  let count = 0;
  for (const [index, user] of users.entries()) {
    if (skip.has(user.email)) continue;
    const form = new FormData();
    form.set("username", user.username);
    form.set("email", user.email);
    form.set("password", password);
    form.set("profileImg", new Blob([await avatar(index)], { type: "image/png" }), "avatar.png");
    // 通常の登録APIに画像の保存とパスワードのハッシュ化を任せる。
    const response = await fetch(origin + "/user/register", {
      method: "POST", body: form, redirect: "error", signal: AbortSignal.timeout(120000),
    });
    if (response.status !== 200) {
      console.error(user.email, "HTTP", response.status);
      throw new Error("registration failed");
    }
    const row = await prisma.user.findUnique({
      where: { email: user.email },
      select: { username: true, profileImg: true, password: true },
    });
    if (row?.username !== user.username || !row.profileImg.endsWith(".webp") ||
        !(await verify(row.password, password))) throw new Error("verification failed");
    console.log("登録確認", user.email);
    count++;
  }
  console.log("新規登録", count, "スキップ", skip.size);
}

try {
  await seed();
} catch (error) {
  console.error("Seed中断", error instanceof Error ? error.name : "Error");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
