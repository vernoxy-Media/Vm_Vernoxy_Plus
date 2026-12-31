import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Inject, Logger, OnModuleDestroy } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { EventsService } from './events.service';
import { AUTH_TOKENS } from '../auth/application/ports/tokens';
import { TokenService } from '../auth/application/ports/auth.ports';
import { NetworkAccessService } from '../auth/public-api';

/** How often live connections are checked again, so access that runs out closes them without a click. */
const RECHECK_MS = 60_000;

@WebSocketGateway({
  cors: {
    origin: (_origin: string, callback: (err: Error | null, allow?: boolean) => void) => {
      callback(null, true);
    },
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class EventsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(EventsGateway.name);

  constructor(
    private readonly eventsService: EventsService,
    @Inject(AUTH_TOKENS.TokenService)
    private readonly tokenService: TokenService,
    @Inject(NetworkAccessService)
    private readonly networkAccess: NetworkAccessService,
  ) {}

  private recheckTimer?: NodeJS.Timeout;

  afterInit(server: Server) {
    this.eventsService.setServer(server);
    this.logger.log('WebSocket Gateway initialized');

    const recheck = () => void this.closeBlocked().catch((e) => this.logger.error('Could not check live connections', e));
    this.networkAccess.onChange(recheck);
    this.networkAccess.onBlocked((empId) => {
      const theirs = [...this.server.sockets.sockets.values()].filter((c) => c.data?.user?.emp_id === empId);
      void this.closeBlocked(theirs).catch((e) => this.logger.error('Could not close live connections', e));
    });
    this.recheckTimer = setInterval(recheck, RECHECK_MS);
    this.recheckTimer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.recheckTimer);
  }

  /** Closes the live connections of people who may no longer use the app from where they are. */
  private async closeBlocked(clients: Socket[] = [...this.server.sockets.sockets.values()]): Promise<void> {
    if (clients.length === 0) return;
    const blocked = await this.networkAccess.findBlockedConnections(
      clients
        .filter((c) => c.data?.user)
        .map((c) => ({ id: c.id, empId: c.data.user.emp_id as number, sessionId: String(c.data.user.sessionId) })),
    );
    const enforced = await this.networkAccess.isEnforced();
    for (const c of clients) {
      // A connection nobody signed in on gets board updates too, so it is closed while access is limited
      if (!blocked.has(c.id) && !(enforced && c.data?.anonymous)) continue;
      c.emit('network:blocked');
      c.disconnect(true);
    }
  }

  async handleConnection(client: Socket) {
    try {
      const authHeader =
        (client.handshake.headers?.authorization as string) || '';
      const token =
        client.handshake.auth?.token ||
        (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
        (client.handshake.query?.token as string);

      if (token) {
        try {
          const payload = await this.tokenService.verifyAccessToken(token);
          const empId = Number(payload.sub);
          client.data.user = {
            emp_id: empId,
            sessionId: payload.sid,
          };
          await this.closeBlocked([client]);
          if (client.disconnected) return;
          client.join(`user:${empId}`);
          client.join('tasks:board');
          client.join('auth:users');
          this.eventsService.userConnected(empId, client.id);
          this.logger.log(
            `Authenticated socket connected: ${client.id} (emp_id: ${empId})`,
          );
          return;
        } catch (err) {
          this.logger.debug(
            `Token verification failed for socket ${client.id}: ${(err as Error).message}`,
          );
        }
      }

      // Allow public/anonymous socket or pending handshake, join general board
      client.data.user = undefined;
      client.data.anonymous = true;
      await this.closeBlocked([client]);
      if (client.disconnected) return;
      client.join('tasks:board');
      this.logger.log(`Anonymous socket connected: ${client.id}`);
    } catch (e) {
      this.logger.error(`Error handling socket connection ${client.id}`, e);
    }
  }

  handleDisconnect(client: Socket) {
    const empId = client.data?.user?.emp_id;
    if (empId) this.eventsService.userDisconnected(empId, client.id);
    this.logger.log(`Socket disconnected: ${client.id}`);
  }

  /** The page has seen no mouse, key or touch for a while. */
  @SubscribeMessage('presence:idle')
  handleIdle(@ConnectedSocket() client: Socket) {
    const empId = client.data?.user?.emp_id;
    if (empId) this.eventsService.setIdle(empId, client.id, true);
  }

  @SubscribeMessage('presence:active')
  handleActive(@ConnectedSocket() client: Socket) {
    const empId = client.data?.user?.emp_id;
    if (empId) this.eventsService.setIdle(empId, client.id, false);
  }

  @SubscribeMessage('join:project')
  handleJoinProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: any,
  ) {
    const rawId = typeof data === 'object' && data !== null ? data.projectId : data;
    const projectId = Number(rawId);
    if (projectId && !isNaN(projectId)) {
      const room = `project:${projectId}`;
      client.join(room);
      this.logger.log(`Socket ${client.id} joined room ${room}`);
      return { success: true, room };
    }
    return { success: false, message: 'Invalid projectId' };
  }

  @SubscribeMessage('leave:project')
  handleLeaveProject(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: any,
  ) {
    const rawId = typeof data === 'object' && data !== null ? data.projectId : data;
    const projectId = Number(rawId);
    if (projectId && !isNaN(projectId)) {
      const room = `project:${projectId}`;
      client.leave(room);
      this.logger.log(`Socket ${client.id} left room ${room}`);
      return { success: true, room };
    }
    return { success: false, message: 'Invalid projectId' };
  }
}
