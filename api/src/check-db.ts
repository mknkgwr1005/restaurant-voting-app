import { prisma } from './prisma.js'

try {
  await prisma.$queryRaw`SELECT 1`
  console.log('Prisma 経由で PostgreSQL 接続成功')
} catch (error) {
  const code = error instanceof Error && 'code' in error ? error.code : 'unknown'
  console.error('PostgreSQL 接続失敗', code)
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
