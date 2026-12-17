import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { Connectivity } from './connectivity';
import { clearOfflineCache, OFFLINE_CACHE, offlineCacheInterceptor } from './offline-cache';

/** A minimal Cache Storage: jsdom has none. */
function fakeCaches() {
  const stores = new Map<string, Map<string, string>>();
  return {
    stores,
    api: {
      open: async (name: string) => {
        const store = stores.get(name) ?? new Map<string, string>();
        stores.set(name, store);
        return {
          put: async (url: string, response: Response) => {
            store.set(url, await response.text());
          },
          match: async (url: string) => (store.has(url) ? new Response(store.get(url)) : undefined),
        };
      },
      delete: async (name: string) => stores.delete(name),
    },
  };
}

describe('offlineCacheInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;
  let storage: ReturnType<typeof fakeCaches>;

  beforeEach(() => {
    storage = fakeCaches();
    vi.stubGlobal('caches', storage.api);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([offlineCacheInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    http.verify();
    vi.unstubAllGlobals();
  });

  async function stored(url: string) {
    await vi.waitFor(() => expect(storage.stores.get(OFFLINE_CACHE)?.has(url)).toBe(true));
  }

  it('serves the last answer when the server cannot be reached, and says the app is offline', async () => {
    const url = '/api/insights/overview?month=2026-09';
    const first = firstValueFrom(
      client.get('/api/insights/overview', { params: { month: '2026-09' } }),
    );
    http.expectOne(url).flush({ spent: 4383.8 });
    expect(await first).toEqual({ spent: 4383.8 });
    await stored(url);

    const second = firstValueFrom(
      client.get('/api/insights/overview', { params: { month: '2026-09' } }),
    );
    http.expectOne(url).error(new ProgressEvent('error'), { status: 0 });
    expect(await second).toEqual({ spent: 4383.8 });
    expect(TestBed.inject(Connectivity).offline()).toBe(true);
  });

  it('passes on errors the server sent, and unreachable reads with nothing cached', async () => {
    const notFound = firstValueFrom(client.get('/api/insights/categories/x'));
    http.expectOne('/api/insights/categories/x').flush(null, { status: 404, statusText: 'No' });
    await expect(notFound).rejects.toMatchObject({ status: 404 });

    const unreachable = firstValueFrom(client.get('/api/transactions'));
    http.expectOne('/api/transactions').error(new ProgressEvent('error'), { status: 0 });
    await expect(unreachable).rejects.toMatchObject({ status: 0 });
  });

  it('never caches writes or sign-in requests', async () => {
    void firstValueFrom(client.post('/api/imports', {}));
    http.expectOne('/api/imports').flush({});
    void firstValueFrom(client.get('/api/auth/providers'));
    http.expectOne('/api/auth/providers').flush({});
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(storage.stores.get(OFFLINE_CACHE)?.size ?? 0).toBe(0);
  });

  it('forgets everything on sign-out', async () => {
    void firstValueFrom(client.get('/api/me'));
    http.expectOne('/api/me').flush({ id: '1' });
    await stored('/api/me');
    await clearOfflineCache();
    expect(storage.stores.has(OFFLINE_CACHE)).toBe(false);
  });
});
