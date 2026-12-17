import type { FastifyInstance } from 'fastify';

/** Valid Romanian company identifiers (check digit verified): the three recorded ANAF fixtures. */
export const CUI_BUCURESTI = '14399840';
export const CUI_CLUJ = '5022670';
export const CUI_BACAU = '2816464';

export const BUCHAREST_ADDRESS = { country: 'RO', countyCode: 'B', sector: 2, city: 'București' } as const;

export function roCompany(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    clientType: 'ro_company',
    cui: CUI_BUCURESTI,
    name: 'Client Test SRL',
    address: BUCHAREST_ADDRESS,
    ...overrides,
  };
}

/** Thin wrappers over app.inject for the clients routes. */
export function clientsApi(app: FastifyInstance, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  return {
    create: (payload: unknown) =>
      app.inject({ method: 'POST', url: '/v1/clients', headers, payload: payload as object }),
    get: (id: string) => app.inject({ method: 'GET', url: `/v1/clients/${id}`, headers }),
    list: (query = '') => app.inject({ method: 'GET', url: `/v1/clients${query}`, headers }),
    patch: (id: string, payload: unknown) =>
      app.inject({ method: 'PATCH', url: `/v1/clients/${id}`, headers, payload: payload as object }),
    archive: (id: string) => app.inject({ method: 'POST', url: `/v1/clients/${id}/archive`, headers }),
    restore: (id: string) => app.inject({ method: 'POST', url: `/v1/clients/${id}/restore`, headers }),
    diff: (id: string) => app.inject({ method: 'POST', url: `/v1/clients/${id}/anaf-diff`, headers }),
  };
}
