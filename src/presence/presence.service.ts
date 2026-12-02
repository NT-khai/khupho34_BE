import { Injectable } from '@nestjs/common';

const visitorTtlMs = 90_000;
const maxTrackedVisitors = 50_000;
const visitorIdPattern = /^[a-zA-Z0-9_-]{8,64}$/;

@Injectable()
export class PresenceService {
  private readonly visitors = new Map<string, number>();

  ping(visitorId: unknown, now = Date.now()): number {
    this.prune(now);
    if (typeof visitorId === 'string' && visitorIdPattern.test(visitorId)) {
      if (
        !this.visitors.has(visitorId) &&
        this.visitors.size >= maxTrackedVisitors
      ) {
        const oldestKey = this.visitors.keys().next().value;
        if (oldestKey !== undefined) this.visitors.delete(oldestKey);
      }
      this.visitors.set(visitorId, now);
    }
    return this.visitors.size;
  }

  leave(visitorId: unknown): void {
    if (typeof visitorId === 'string' && visitorIdPattern.test(visitorId)) {
      this.visitors.delete(visitorId);
    }
  }

  getActiveVisitors(now = Date.now()): number {
    this.prune(now);
    return this.visitors.size;
  }

  private prune(now: number): void {
    const cutoff = now - visitorTtlMs;
    for (const [id, lastSeen] of this.visitors) {
      if (lastSeen < cutoff) this.visitors.delete(id);
    }
  }
}
