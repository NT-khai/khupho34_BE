import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { WebSocket, WebSocketServer } from 'ws';
import { getAuthCookie } from '../authentication/auth-cookies.js';
import { validateTokenPayload } from '../authentication/auth-payload.js';
import { getTokenSecret } from '../authentication/auth.config.js';
import { AuthService } from '../authentication/auth.service.js';
import { users_role } from '../generated/prisma/enums.js';

const socketPath = '/admin/notifications';
const feedbackEvent = JSON.stringify({ type: 'feedback.created' });

@Injectable()
export class FeedbackNotifications implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  private readonly origins = new Set(
    (process.env.ADMIN_WS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
      .split(',').map((origin) => origin.trim()),
  );
  private readonly alive = new WeakSet<WebSocket>();
  private server?: Server;
  private heartbeat?: NodeJS.Timeout;

  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
  ) {}

  onApplicationBootstrap() {
    this.server = this.adapter.httpAdapter.getHttpServer() as Server;
    this.server.on('upgrade', this.upgrade);
    this.heartbeat = setInterval(() => {
      for (const socket of this.sockets.clients) {
        if (socket.readyState !== WebSocket.OPEN) continue;
        if (!this.alive.delete(socket)) socket.terminate();
        else socket.ping();
      }
    }, 25_000);
    this.heartbeat.unref();
  }

  onModuleDestroy() {
    this.server?.off('upgrade', this.upgrade);
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const socket of this.sockets.clients) socket.terminate();
    this.sockets.close();
  }

  feedbackCreated() {
    for (const socket of this.sockets.clients) {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 16_384) {
        socket.send(feedbackEvent, (error) => { if (error) socket.terminate(); });
      }
    }
  }

  getActiveAdminCount(): number {
    let count = 0;
    for (const socket of this.sockets.clients) {
      if (socket.readyState === WebSocket.OPEN) count++;
    }
    return count;
  }

  private readonly upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (request.url !== socketPath) { reject(socket, '404 Not Found'); return; }
    if (!request.headers.origin || !this.origins.has(request.headers.origin)) {
      reject(socket, '403 Forbidden');
      return;
    }
    const token = getAuthCookie(request, 'access');
    if (!token) { reject(socket, '401 Unauthorized'); return; }
    socket.once('error', () => socket.destroy());
    const timeout = setTimeout(() => socket.destroy(), 5000).unref();
    void this.accept(request, socket, head, token).finally(() => clearTimeout(timeout));
  };

  private async accept(request: IncomingMessage, socket: Duplex, head: Buffer, token: string) {
    try {
      const payload = await this.jwt.verifyAsync<{ exp?: number }>(token, {
        secret: getTokenSecret('access'),
        algorithms: ['HS256'],
      });
      const { id } = validateTokenPayload(payload, 'access');
      const user = await this.auth.findProfile(id);
      if (socket.destroyed) return;
      if (user?.role !== users_role.SUPER_ADMIN) { reject(socket, '403 Forbidden'); return; }
      const lifetime = (payload.exp ?? 0) * 1000 - Date.now();
      if (lifetime <= 0) { reject(socket, '401 Unauthorized'); return; }
      this.sockets.handleUpgrade(request, socket, head, (client) => {
        this.alive.add(client);
        client.on('pong', () => this.alive.add(client));
        client.on('error', () => client.terminate());
        const expiry = setTimeout(() => client.close(4001), lifetime).unref();
        client.once('close', () => clearTimeout(expiry));
      });
    } catch {
      if (!socket.destroyed) reject(socket, '401 Unauthorized');
    }
  }
}

function reject(socket: Duplex, status: string) {
  socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
}
