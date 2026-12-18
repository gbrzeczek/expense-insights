import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ME_URL } from './auth.models';
import { xsrfRetryInterceptor } from './xsrf-retry.interceptor';

describe('xsrfRetryInterceptor', () => {
  let http: HttpTestingController;
  let client: HttpClient;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([xsrfRetryInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    client = TestBed.inject(HttpClient);
  });

  afterEach(() => http.verify());

  const rejected = [{ code: 'antiforgery' }, { status: 400, statusText: 'Bad Request' }] as const;

  it('gets a fresh token and sends a rejected change once more', async () => {
    const request = firstValueFrom(client.post('/api/imports', 'body'));
    http.expectOne({ method: 'POST', url: '/api/imports' }).flush(...rejected);
    http.expectOne({ method: 'GET', url: ME_URL }).flush({});
    http.expectOne({ method: 'POST', url: '/api/imports' }).flush({ ok: true });

    await expect(request).resolves.toEqual({ ok: true });
  });

  it('gives up after one retry', async () => {
    const request = firstValueFrom(client.post('/api/imports', 'body'));
    http.expectOne({ method: 'POST', url: '/api/imports' }).flush(...rejected);
    http.expectOne({ method: 'GET', url: ME_URL }).flush({});
    http.expectOne({ method: 'POST', url: '/api/imports' }).flush(...rejected);

    await expect(request).rejects.toMatchObject({ status: 400 });
  });

  it('leaves other errors alone', async () => {
    const request = firstValueFrom(client.post('/api/imports', 'body'));
    http
      .expectOne({ method: 'POST', url: '/api/imports' })
      .flush({ code: 'headerMismatch' }, { status: 422, statusText: 'Unprocessable Entity' });

    await expect(request).rejects.toMatchObject({ status: 422 });
  });
});
