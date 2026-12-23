import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('DATABASE_URL が未設定です')

const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 })
export const prisma = new PrismaClient({ adapter })
