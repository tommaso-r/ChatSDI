import { describe, expect, it, vi } from 'vitest';
import { FicClient } from '../src/client/fic-client.js';
import { McpAppError } from '../src/errors.js';

describe('FicClient', () => {
  it('sends Bearer authorization header and query parameters', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: [{ id: 1, name: 'Acme S.r.l.' }] }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'RateLimit-HourlyRemaining': '995',
          'RateLimit-HourlyLimit': '1000',
        },
      }),
    );

    const client = new FicClient({
      accessToken: 'a/secret-token',
      defaultCompanyId: 42,
      fetchImpl: fetchMock,
    });

    const res = await client.request<{ data: Array<{ id: number; name: string }> }>({
      method: 'GET',
      path: '/c/42/entities/clients',
      query: { q: "vat_number = '01234567890'", page: 2, empty: undefined },
    });

    expect(res.data.data[0]?.name).toBe('Acme S.r.l.');
    expect(res.rateLimit).toEqual({ hourlyRemaining: 995, hourlyLimit: 1000 });

    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(String(calledUrl)).toBe(
      'https://api-v2.fattureincloud.it/c/42/entities/clients?q=vat_number+%3D+%2701234567890%27&page=2',
    );
    expect((calledInit?.headers as Record<string, string>).Authorization).toBe('Bearer a/secret-token');
  });

  it('normalizes 422 validation_result and extra.totals errors', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            message: 'Invalid request.',
            validation_result: { 'data.items_list.0.name': ['Required'] },
          },
          extra: { totals: { amount_gross: 122 } },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = new FicClient({ accessToken: 'a/tok', fetchImpl: fetchMock });

    await expect(
      client.request({ method: 'POST', path: '/c/1/issued_documents', body: { data: {} } }),
    ).rejects.toMatchObject({
      code: 'FIC_VALIDATION_ERROR',
      status: 422,
      message: 'Invalid request.',
      validationResult: { 'data.items_list.0.name': ['Required'] },
      extra: { totals: { amount_gross: 122 } },
    });
  });

  it('normalizes 429 rate limit with Retry-After', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Too Many Requests' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '120' },
      }),
    );

    const client = new FicClient({ accessToken: 'a/tok', fetchImpl: fetchMock });

    await expect(client.request({ method: 'GET', path: '/user/companies' })).rejects.toMatchObject({
      code: 'FIC_RATE_LIMITED',
      status: 429,
      retryAfterSeconds: 120,
    });
  });

  it('blocks mutating requests in read-only mode but permits readOnlySafe calculations', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: { amount_gross: 122 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const client = new FicClient({
      accessToken: 'a/tok',
      readOnly: true,
      fetchImpl: fetchMock,
    });

    await expect(
      client.request({ method: 'POST', path: '/c/1/entities/clients', body: { data: { name: 'X' } } }),
    ).rejects.toBeInstanceOf(McpAppError);
    expect(fetchMock).not.toHaveBeenCalled();

    const calc = await client.request({
      method: 'POST',
      path: '/c/1/issued_documents/totals',
      body: { data: {} },
      readOnlySafe: true,
    });
    expect(calc.data).toEqual({ data: { amount_gross: 122 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns plain XML string for text responses', async () => {
    const xml = '<?xml version="1.0"?><FatturaElettronica />';
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } }),
    );

    const client = new FicClient({ accessToken: 'a/tok', fetchImpl: fetchMock });
    const res = await client.request<string>({
      method: 'GET',
      path: '/c/1/issued_documents/10/e_invoice/xml',
      responseType: 'text',
    });

    expect(res.data).toBe(xml);
  });

  it('aborts with FIC_TIMEOUT when reading the response body stalls', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const signal = init?.signal;
      const stalledBody = new ReadableStream({
        start(controller) {
          signal?.addEventListener('abort', () => {
            const abortErr = new Error('The operation was aborted.');
            abortErr.name = 'AbortError';
            controller.error(abortErr);
          });
        },
      });
      return new Response(stalledBody, {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const client = new FicClient({
      accessToken: 'a/tok',
      timeoutMs: 25,
      fetchImpl: fetchMock,
    });

    await expect(client.request({ method: 'GET', path: '/user/info' })).rejects.toMatchObject({
      code: 'FIC_TIMEOUT',
    });
  });
});
