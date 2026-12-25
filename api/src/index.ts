import { prisma } from "./prisma.js";
import { buildApp } from "./app.js";
import { profileStorage } from "./storage.js";

const app = await buildApp({
  storage: profileStorage(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY),
  secret: process.env.JWT_SECRET,
  findProfile: (id) =>
    prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true },
    }),
  findUser: (email) =>
    prisma.user.findUnique({
      where: { email },
      select: { id: true, password: true },
    }),
  registerUser: (username, email, password, profileImg) =>
    prisma.user.create({
      data: {
        username,
        email,
        password,
        profileImg,
      },
    }),
});
app.addHook("onClose", async () => {
  await prisma.$disconnect();
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close();
  });
}
const address = await app.listen({
  port: Number(process.env.PORT ?? 3000),
  host: process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1",
});
console.log("API listening:", address);
