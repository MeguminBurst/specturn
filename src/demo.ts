function catalog(next: boolean) {
  const ok = (schema: unknown) => ({
    '200': { description: 'OK', content: { 'application/json': { schema } } },
  })
  const string = { type: 'string' },
    track = { $ref: '#/components/schemas/Track' }
  const section = { type: 'string', enum: next ? ['album', 'artist'] : ['album', 'artist', 'track'] }
  return {
    openapi: '3.0.3',
    info: { title: 'Soundwave API', version: next ? '1.9.0' : '1.8.0' },
    paths: {
      '/catalog/search': {
        get: {
          parameters: [
            { name: 'kind', in: 'query', schema: section },
            { name: 'limit', in: 'query', schema: { type: 'integer', maximum: next ? 50 : 100 } },
          ],
          responses: ok({ type: 'array', items: string }),
        },
      },
      '/tracks/{id}': {
        parameters: [{ in: 'path', name: 'id', required: true, schema: string }],
        get: { responses: ok(track) },
      },
      '/playlists': {
        post: {
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: next ? ['title', 'owner'] : ['title'],
                  properties: { title: string, owner: string },
                },
              },
            },
          },
          responses: ok(string),
        },
      },
      '/radio': {
        get: {
          responses: next ? { ...ok(string), '429': { description: 'Rate limited' } } : ok(string),
        },
      },
      '/recent': {
        get: {
          parameters: next ? [] : [{ name: 'cursor', in: 'query', schema: string }],
          responses: ok(string),
        },
      },
      ...(next
        ? { '/lyrics': { get: { responses: ok(string) } } }
        : { '/legacy/search': { get: { responses: ok(string) } } }),
    },
    components: {
      schemas: {
        Track: {
          type: 'object',
          required: next ? ['id'] : ['id', 'url'],
          properties: {
            id: string,
            url: string,
            status: { type: 'string', enum: next ? ['live', 'draft', 'archived'] : ['live', 'draft'] },
            ...(next ? { cover: string } : {}),
          },
        },
      },
    },
  }
}
export const sample = [catalog(false), catalog(true)]
