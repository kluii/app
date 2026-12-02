// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Tag routes: parse, load the board through `loadBoardFor`, call the service.
 * The wiring-only rule of app.ts holds here like everywhere else.
 */
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app.js';
import type { Db } from '../db.js';
import { requireActor } from '../auth/request.js';
import { fromZod } from '../lib/errors.js';
import { tagIdSchema, createTagSchema, patchTagSchema } from '../contracts/tags.js';
import { createBoardTag, deleteTag, listBoardTags, updateTag } from './service.js';

export function registerTagRoutes(app: FastifyInstance, context: AppContext): void {
  const database = (): Db => {
    if (!context.db) throw new Error('database is not available');
    return context.db;
  };

  app.get('/api/v1/boards/:id/tags', async (request) => {
    const actor = requireActor(request);
    const { id } = request.params as { id: string };
    return { items: await listBoardTags(database(), actor, id) };
  });

  app.post('/api/v1/boards/:id/tags', async (request, reply) => {
    const actor = requireActor(request);
    const { id } = request.params as { id: string };
    const parsed = createTagSchema.safeParse(request.body);
    if (!parsed.success) throw fromZod(parsed.error);
    const { tag, created } = await createBoardTag(
      { db: database(), actor, hub: context.hub },
      id,
      parsed.data,
    );
    // 201 for a new row, 200 with the existing one when the name is taken —
    // the second caller's colour is not applied.
    return reply.code(created ? 201 : 200).send(tag);
  });

  app.patch('/api/v1/tags/:id', async (request) => {
    const actor = requireActor(request);
    const { id } = request.params as { id: string };
    const parsedId = tagIdSchema.safeParse(id);
    if (!parsedId.success) throw fromZod(parsedId.error);
    const parsed = patchTagSchema.safeParse(request.body);
    if (!parsed.success) throw fromZod(parsed.error);
    return updateTag({ db: database(), actor, hub: context.hub }, parsedId.data, parsed.data);
  });

  app.delete('/api/v1/tags/:id', async (request, reply) => {
    const actor = requireActor(request);
    const { id } = request.params as { id: string };
    const parsedId = tagIdSchema.safeParse(id);
    if (!parsedId.success) throw fromZod(parsedId.error);
    await deleteTag({ db: database(), actor, hub: context.hub }, parsedId.data);
    return reply.code(204).send();
  });
}
