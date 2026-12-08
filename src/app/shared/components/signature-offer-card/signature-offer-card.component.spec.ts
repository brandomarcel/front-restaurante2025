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
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('1 año');
    expect(text).toContain('3 años');
    expect(text).not.toContain('7 días');
    expect(text).not.toContain('5 años');
    expect(text).toContain('Más vigencias en Configuración');
  });

  it('renders nothing on error', () => {
    const fixture = create(false);
    http.expectOne((r) => r.url.includes('get_signature_offer')).flush('x', { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });
});
