import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { SignatureOfferCardComponent } from './signature-offer-card.component';

const PRICES = [
  { label: '7 días', days: 7, price: 5, price_per_year: null, recommended: false },
  { label: '1 año', days: 365, price: 15.99, price_per_year: 15.99, recommended: false },
  { label: '2 años', days: 730, price: 25, price_per_year: 12.5, recommended: true },
  { label: '3 años', days: 1095, price: 33, price_per_year: 11, recommended: false },
  { label: '5 años', days: 1825, price: 50, price_per_year: 10, recommended: false },
];

describe('SignatureOfferCardComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CompanyCapabilitiesService, useValue: { activeBusinessId: 'BUS-TEST' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function create(compact: boolean) {
    const fixture = TestBed.createComponent(SignatureOfferCardComponent);
    fixture.componentInstance.compact = compact;
    fixture.detectChanges();
    return fixture;
  }
  const flush = (body: any) =>
    http.expectOne((r) => r.url.includes('get_signature_offer')).flush(body);

  it('renders all prices, highlights recommended and per-year text', () => {
    const fixture = create(false);
    flush({ message: { data: { person_type: 'Natural', prices: PRICES, whatsapp_url: 'https://wa.me/593', days_left: 3 } } });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Renueva tu firma con nosotros');
    expect(el.textContent).toContain('$15,99');
    expect(el.textContent).toContain('$12,50 por año');
    expect(el.querySelectorAll('[data-recommended="true"]').length).toBe(1);
    expect(el.textContent).toContain('5 años');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('https://wa.me/593');
  });

  it('compact shows only 1, 2 and 3 years', () => {
    const fixture = create(true);
    flush({ message: { data: { person_type: 'Natural', prices: PRICES, whatsapp_url: 'https://wa.me/593', days_left: null } } });
    fixture.detectChanges();
    const labels = Array.from(fixture.nativeElement.querySelectorAll('label')).map((l: any) => l.textContent);
    expect(labels.length).toBe(3);
    expect(labels.some((t: string) => t.includes('1 año'))).toBeTrue();
    expect(labels.some((t: string) => t.includes('3 años'))).toBeTrue();
    expect(labels.some((t: string) => t.includes('7 días') || t.includes('5 años'))).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Vigencias de 7 días a 5 años en Configuración');
  });
  const OFFER = (extra: any = {}) => ({
    message: {
      data: {
        person_type: 'Natural', prices: PRICES, whatsapp_url: 'https://wa.me/593?text=generico',
        whatsapp_number: '593999', business_name: 'CAFETERIA DEMO', ruc: '1790012345001', days_left: 5, ...extra,
      },
    },
  });
  const href = (el: HTMLElement) =>
    decodeURIComponent(el.querySelector('[data-testid="signature-offer-whatsapp"]')!.getAttribute('href')!);

  it('selects the recommended validity by default', () => {
    const fixture = create(false);
    flush(OFFER());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const selected = el.querySelectorAll('[data-selected="true"]');
    expect(selected.length).toBe(1);
    expect(selected[0].getAttribute('data-recommended')).toBe('true');
    expect(href(el)).toContain('2 años');
  });

  it('falls back to 1 year when none is recommended', () => {
    const fixture = create(false);
    flush(OFFER({ prices: PRICES.map((p) => ({ ...p, recommended: false })) }));
    fixture.detectChanges();
    expect(href(fixture.nativeElement)).toContain('1 año');
  });

  it('changing the radio updates data-selected and the WhatsApp link', () => {
    const fixture = create(false);
    flush(OFFER());
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    const oneYear = Array.from(radios).find((r) => r.closest('label')?.textContent?.includes('1 año'))!;
    oneYear.click();
    fixture.detectChanges();
    const selected = el.querySelectorAll('[data-selected="true"]');
    expect(selected.length).toBe(1);
    expect(selected[0].textContent).toContain('1 año');
    const text = href(el);
    expect(text).toContain('1 año');
    expect(text).toContain('$15,99');
    expect(text).toContain('CAFETERIA DEMO');
    expect(text).toContain('1790012345001');
    expect(text).toContain('persona natural');
    expect(el.querySelector('[data-testid="signature-offer-whatsapp"]')!.getAttribute('href')).toContain('https://wa.me/593999?text=');
  });

  it('uses whatsapp_url when there is no whatsapp_number', () => {
    const fixture = create(false);
    flush(OFFER({ whatsapp_number: undefined }));
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="signature-offer-whatsapp"]').getAttribute('href'),
    ).toBe('https://wa.me/593?text=generico');
  });

  it('says persona jurídica for Juridica', () => {
    const fixture = create(false);
    flush(OFFER({ person_type: 'Juridica' }));
    fixture.detectChanges();
    expect(href(fixture.nativeElement)).toContain('persona jurídica');
  });

  it('compact mode renders only 1, 2 and 3 year radios', () => {
    const fixture = create(true);
    flush(OFFER());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('input[type="radio"]').length).toBe(3);
  });

  it('renders nothing on error', () => {
    const fixture = create(false);
    http.expectOne((r) => r.url.includes('get_signature_offer')).flush('x', { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });
});
