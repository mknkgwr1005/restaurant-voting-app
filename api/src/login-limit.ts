import { createHmac, randomBytes } from 'node:crypto'

const windowMs = 60_000
const lockMs = 600_000
const threshold = 10

type Attempts = { failures: number[]; lockedUntil: number }

export class LoginLimit {
  private readonly key = randomBytes(32)
  private readonly entries = new Map<string, Attempts>()

  constructor(private readonly now: () => number = Date.now) {}

  // The process-local key and fingerprint are never persisted or logged.
  fingerprint(ip: string, email: string, password: string) {
    return createHmac('sha256', this.key)
      .update(JSON.stringify([ip, email, password]))
      .digest('hex')
  }

  locked(id: string) {
    return (this.entries.get(id)?.lockedUntil ?? 0) > this.now()
  }

  failed(id: string) {
    const now = this.now()
    const entry = this.entries.get(id)
    // Concurrent failures must not extend an existing lock.
    if (entry && entry.lockedUntil > now) return true
    const failures = entry?.failures.filter(time => time > now - windowMs) ?? []
    failures.push(now)
    const locked = failures.length >= threshold
    this.entries.set(id, locked
      ? { failures: [], lockedUntil: now + lockMs }
      : { failures, lockedUntil: 0 })
    return locked
  }

  prune() {
    const now = this.now()
    for (const [id, entry] of this.entries) {
      if (entry.lockedUntil <= now && entry.failures.every(time => time <= now - windowMs)) {
        this.entries.delete(id)
      }
    }
  }
}
