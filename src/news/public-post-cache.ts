import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createClient, type RedisClientType } from '@redis/client';

const prefix = 'khupho:public-posts:v1:';
const generationKey = prefix + 'generation';
const ttl = 60;
const commandTimeout = 200;

@Injectable()
export class PublicPostCache implements OnModuleDestroy {
  private readonly logger = new Logger(PublicPostCache.name);
  private client?: RedisClientType;
  private pendingGeneration?: string;
  private lastWarning = 0;

  constructor() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return;

    try {
      const endpoint = new URL(url);
      if (
        !['redis:', 'rediss:'].includes(endpoint.protocol) ||
        !endpoint.hostname ||
        endpoint.port === '0'
      ) {
        throw new Error('Invalid Redis endpoint');
      }
      const client = createClient({
        url,
        disableOfflineQueue: true,
        commandsQueueMaxLength: 256,
        pingInterval: 15_000,
        socket: { connectTimeout: 1000, socketTimeout: 30_000 },
      });
      this.client = client;
      client.on('error', () => this.warnUnavailable());
      void client.connect().catch(() => this.warnUnavailable());
    } catch {
      this.logger.warn('Invalid REDIS_URL. Public posts will use MySQL.');
    }
  }

  onModuleDestroy() {
    if (this.client?.isOpen) this.client.destroy();
  }

  private warnUnavailable() {
    const now = Date.now();
    if (now - this.lastWarning >= 60_000) {
      this.lastWarning = now;
      this.logger.warn('Redis cache unavailable. Public posts will use MySQL.');
    }
  }

  private async command<T>(
    run: (client: RedisClientType) => Promise<T>,
  ): Promise<T | undefined> {
    if (!this.client?.isReady) return undefined;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        this.warnUnavailable();
        resolve(undefined);
      }, commandTimeout);
    });
    try {
      return await Promise.race([
        run(this.client.withAbortSignal(controller.signal)),
        timeout,
      ]);
    } catch {
      this.warnUnavailable();
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  async invalidate() {
    if (!this.client) return;
    this.pendingGeneration = randomUUID();
    await this.flushInvalidation();
  }

  private async flushInvalidation() {
    const pending = this.pendingGeneration;
    if (!pending) return;
    const result = await this.command((client) =>
      client.set(generationKey, pending),
    );
    if (result === 'OK' && this.pendingGeneration === pending) {
      this.pendingGeneration = undefined;
    }
  }

  async lookup<T>(
    scope: string | undefined,
  ): Promise<{ key?: string; value?: T }> {
    if (!scope || !this.client?.isReady) return {};
    await this.flushInvalidation();
    if (this.pendingGeneration) return {};

    let generation = await this.command((client) => client.get(generationKey));
    if (generation === null) {
      const initial = randomUUID();
      const result = await this.command((client) =>
        client.set(generationKey, initial, { condition: 'NX' }),
      );
      generation =
        result === 'OK'
          ? initial
          : await this.command((client) => client.get(generationKey));
    }
    if (!generation) return {};

    const key = `${prefix}${generation}:${scope}`;
    const raw = await this.command((client) => client.get(key));
    if (raw === undefined) return {};
    if (raw === null) return { key };
    try {
      return { key, value: JSON.parse(raw) as T };
    } catch {
      return { key };
    }
  }

  async store(key: string | undefined, value: unknown) {
    if (!key || this.pendingGeneration) return;
    const serialized = JSON.stringify(value);
    if (Buffer.byteLength(serialized) > 256 * 1024) return;
    await this.command((client) =>
      client.set(key, serialized, { expiration: { type: 'EX', value: ttl } }),
    );
  }

  async remember<T>(scope: string | undefined, load: () => Promise<T>) {
    const { key, value } = await this.lookup<T>(scope);
    if (value !== undefined) return value;
    const result = await load();
    await this.store(key, result);
    return result;
  }
}
