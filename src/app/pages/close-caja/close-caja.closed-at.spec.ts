import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxSpinnerService } from 'ngx-spinner';
import { of } from 'rxjs';
import { CajaAbiertaGuard } from 'src/app/core/guards/caja-abierta.guard';
import { AlertService } from 'src/app/core/services/alert.service';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { CajasService } from 'src/app/services/cajas.service';
import { CloseCajaComponent } from './close-caja.component';

describe('Cierre de caja — fecha del cierre registrado', () => {
  let fixture: ComponentFixture<CloseCajaComponent>;
  let component: CloseCajaComponent;

  beforeEach(() => {
    localStorage.setItem('user', JSON.stringify({ email: 'ana@x.com' }));
    TestBed.configureTestingModule({
      imports: [CloseCajaComponent],
      providers: [
        provideRouter([]),
        { provide: CajasService, useValue: {
          getDatosCierre: () => of({ message: {} }),
          getDashboardMetrics: () => of({ message: { data: { cash: null } } }),
          create_cierre_de_caja: () => of({ message: {} })
        } },
        { provide: AlertService, useValue: { success: () => undefined, error: () => undefined, confirm: () => Promise.resolve({ isConfirmed: true }) } },
        { provide: NgxSpinnerService, useValue: { show: () => undefined, hide: () => undefined } },
        { provide: CompanyCapabilitiesService, useValue: { isEnabled: () => true, hasPermission: () => true } },
        { provide: CajaAbiertaGuard, useValue: { invalidateCache: () => undefined } }
      ]
    });
    fixture = TestBed.createComponent(CloseCajaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => localStorage.removeItem('user'));

  /** Texto de la celda «Fecha» de la tarjeta «Caja cerrada». */
  function shownDate(lastClose: any): string {
    component.lastClose = lastClose;
    fixture.detectChanges();
    const term = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('dt'))
      .find((dt) => dt.textContent!.trim() === 'Fecha')!;
    return term.nextElementSibling!.textContent!.trim();
  }

  const close = { closed_at: '2026-12-23 13:54:00.723131', status: 'Confirmado', cash_counted: 32, difference: -3 };

  it('el getter cambia el espacio de Frappe por T', () => {
    component.lastClose = close;
    expect(component.closedAt).toBe('2026-12-23T13:54:00.723131');
  });

  it('la pantalla muestra día y hora sin microsegundos', () => {
    expect(shownDate(close)).toBe('23/12/2026 13:54');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('723131');
  });

  it('usa fecha_cierre cuando falta closed_at', () => {
    expect(shownDate({ fecha_cierre: '2026-12-22 08:05:09.000001' })).toBe('22/12/2026 08:05');
    expect(component.closedAt).toBe('2026-12-22T08:05:09.000001');
  });

  it('sin fecha muestra —', () => {
    expect(shownDate({ status: 'Confirmado' })).toBe('—');
    expect(component.closedAt).toBe('');
  });
});
