import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import {
  FamilyService,
  SEED_CLAN_ID,
  ServiceError,
  type ActorContext,
  type FamilyRepository,
} from '@giapha/db';
import { extractSessionClaims } from './auth';
import {
  createEventSchema,
  createPersonSchema,
  createRelationshipSchema,
  importQuerySchema,
  kinshipQuerySchema,
  peopleQuerySchema,
  treeQuerySchema,
  updateMembershipSchema,
  updatePersonSchema,
} from './validation';

export interface AppDependencies {
  repo: FamilyRepository;
  jwtSecret: string;
  defaultClanId?: string;
  logger?: boolean;
}

function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown,
): FastifyReply {
  return reply.code(statusCode).send({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  });
}

export function buildApp(deps: AppDependencies): FastifyInstance {
  const defaultClanId = deps.defaultClanId ?? SEED_CLAN_ID;
  const service = new FamilyService(deps.repo);

  const app = Fastify({
    logger: deps.logger
      ? {
          redact: {
            paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
            censor: '[REDACTED]',
          },
        }
      : false,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ServiceError) {
      return sendError(reply, error.statusCode, error.code, error.message);
    }
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
    const message = statusCode >= 500 ? 'Lỗi máy chủ nội bộ.' : 'Yêu cầu không hợp lệ.';
    if (statusCode >= 500) {
      app.log.error({ errName: error.name, statusCode }, 'Unhandled API error');
    }
    return sendError(reply, statusCode, 'INTERNAL_ERROR', message);
  });

  async function requireActor(
    request: FastifyRequest,
    reply: FastifyReply,
    clanId: string,
  ): Promise<ActorContext | null> {
    const claims = extractSessionClaims(request, deps.jwtSecret);
    if (!claims) {
      sendError(reply, 401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để tiếp tục.');
      return null;
    }

    const user = await deps.repo.upsertUserByOpenId({
      openId: claims.openId,
      displayName: claims.name ?? 'Thành viên',
      email: claims.email,
      avatarUrl: claims.avatarUrl,
    });

    const membership = await service.ensureMembershipForLogin(clanId, user);
    return { user, membership };
  }

  // Health route (unauthenticated)
  app.get('/health', async () => ({ ok: true, service: 'giapha-api' }));

  // Authenticated profile + memberships
  app.get('/api/me', async (request, reply) => {
    const claims = extractSessionClaims(request, deps.jwtSecret);
    if (!claims) {
      return sendError(reply, 401, 'UNAUTHORIZED', 'Chưa đăng nhập.');
    }

    const user = await deps.repo.upsertUserByOpenId({
      openId: claims.openId,
      displayName: claims.name ?? 'Thành viên',
      email: claims.email,
      avatarUrl: claims.avatarUrl,
    });

    const clan = await deps.repo.getClan(defaultClanId);
    if (clan) {
      await service.ensureMembershipForLogin(defaultClanId, user);
    }

    const memberships = await deps.repo.listMembershipsForUser(user.id);
    return {
      user: {
        id: user.id,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      },
      memberships,
    };
  });

  // Read tree projection
  app.get<{ Params: { clanId: string } }>('/api/clans/:clanId/tree', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = treeQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Tham số cây gia phả không hợp lệ.', parsed.error.flatten());
    }

    return service.getTree(request.params.clanId, actor, parsed.data);
  });

  // Search/filter people
  app.get<{ Params: { clanId: string } }>('/api/clans/:clanId/people', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = peopleQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Tham số tìm kiếm không hợp lệ.', parsed.error.flatten());
    }

    const people = await service.listPeople(request.params.clanId, actor, parsed.data);
    return { people };
  });

  // Person detail
  app.get<{ Params: { clanId: string; personId: string } }>(
    '/api/clans/:clanId/people/:personId',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      return service.getPersonDetail(request.params.clanId, actor, request.params.personId);
    },
  );

  // Create person
  app.post<{ Params: { clanId: string } }>('/api/clans/:clanId/people', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = createPersonSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Dữ liệu thành viên không hợp lệ.', parsed.error.flatten());
    }

    const person = await service.createPerson(request.params.clanId, actor, parsed.data);
    return reply.code(201).send({ person });
  });

  // Update person
  app.patch<{ Params: { clanId: string; personId: string } }>(
    '/api/clans/:clanId/people/:personId',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      const parsed = updatePersonSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật không hợp lệ.', parsed.error.flatten());
      }

      const person = await service.updatePerson(
        request.params.clanId,
        actor,
        request.params.personId,
        parsed.data,
      );
      return { person };
    },
  );

  // Create relationship
  app.post<{ Params: { clanId: string } }>(
    '/api/clans/:clanId/relationships',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      const parsed = createRelationshipSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Dữ liệu quan hệ không hợp lệ.', parsed.error.flatten());
      }

      const relationship = await service.createRelationship(
        request.params.clanId,
        actor,
        parsed.data,
      );
      return reply.code(201).send({ relationship });
    },
  );

  // Delete relationship
  app.delete<{ Params: { clanId: string; relationshipId: string } }>(
    '/api/clans/:clanId/relationships/:relationshipId',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      return service.deleteRelationship(
        request.params.clanId,
        actor,
        request.params.relationshipId,
      );
    },
  );

  // Kinship calculation
  app.get<{ Params: { clanId: string } }>('/api/clans/:clanId/kinship', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = kinshipQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Cần cung cấp tham số from và to.', parsed.error.flatten());
    }

    return service.getKinship(request.params.clanId, actor, parsed.data.from, parsed.data.to);
  });

  // Create event (editor/admin)
  app.post<{ Params: { clanId: string } }>('/api/clans/:clanId/events', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = createEventSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Dữ liệu sự kiện không hợp lệ.', parsed.error.flatten());
    }

    const event = await service.createEvent(request.params.clanId, actor, parsed.data);
    return reply.code(201).send({ event });
  });

  // Update membership role/status (admin only)
  app.patch<{ Params: { clanId: string; userId: string } }>(
    '/api/clans/:clanId/memberships/:userId',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      const parsed = updateMembershipSchema.safeParse(request.body);
      if (!parsed.success) {
        return sendError(reply, 400, 'VALIDATION_ERROR', 'Dữ liệu phân quyền không hợp lệ.', parsed.error.flatten());
      }

      const membership = await service.updateMembership(
        request.params.clanId,
        actor,
        request.params.userId,
        parsed.data,
      );
      return { membership };
    },
  );

  // Audit revisions (admin only)
  app.get<{ Params: { clanId: string } }>(
    '/api/clans/:clanId/revisions',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      const revisions = await service.listRevisions(request.params.clanId, actor);
      return { revisions };
    },
  );

  // Undo latest reversible revision (admin only)
  app.post<{ Params: { clanId: string } }>(
    '/api/clans/:clanId/revisions/undo',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      return service.undoLatestRevision(request.params.clanId, actor);
    },
  );

  // Data health report (editor/admin)
  app.get<{ Params: { clanId: string } }>(
    '/api/clans/:clanId/data-health',
    async (request, reply) => {
      const actor = await requireActor(request, reply, request.params.clanId);
      if (!actor) return;

      const issues = await service.getDataHealth(request.params.clanId, actor);
      return { issues };
    },
  );

  // Export clan bundle (admin)
  app.get<{ Params: { clanId: string } }>('/api/clans/:clanId/export', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    return service.exportClan(request.params.clanId, actor);
  });

  // Import clan bundle with dry-run support (admin)
  app.post<{ Params: { clanId: string } }>('/api/clans/:clanId/import', async (request, reply) => {
    const actor = await requireActor(request, reply, request.params.clanId);
    if (!actor) return;

    const parsed = importQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Tham số import không hợp lệ.');
    }

    return service.importClan(request.params.clanId, actor, request.body, {
      dryRun: parsed.data.dryRun,
    });
  });

  return app;
}
