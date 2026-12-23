import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AlertService } from 'src/app/core/services/alert.service';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { CajasService } from 'src/app/services/cajas.service';
import { CashManagementComponent } from './cash-management.component';

describe('Caja — gestión: tipo de retiro', () => {
  it('motivo distinto: título y etiqueta; antiguo: sin etiqueta; motivo igual al tipo: una sola vez', () => {
    const withdrawals = [
      { name: 'R1', user: 'ana@x.com', posted_at: '2026-10-01 10:00:00', amount: 10, withdrawal_type: 'Propietario', reason: 'Luis' },
      { name: 'R2', user: 'ana@x.com', posted_at: '2026-10-01 11:00:00', amount: 5, reason: 'Viejo' },
      { name: 'R3', user: 'ana@x.com', posted_at: '2026-10-01 12:00:00', amount: 3, withdrawal_type: 'Deposito', reason: 'Depósito al banco' }
    ];
    TestBed.configureTestingModule({
      imports: [CashManagementComponent],
      providers: [
        provideRouter([]),
        { provide: CajasService, useValue: { getCashRegisterHistory: () => of({ message: { data: { withdrawals } } }) } },
        { provide: AlertService, useValue: { error: jasmine.createSpy('error') } },
        { provide: CompanyCapabilitiesService, useValue: { isEnabled: () => true, hasPermission: () => true } }
      ]
    });
    const fixture = TestBed.createComponent(CashManagementComponent);
    fixture.detectChanges();
    fixture.componentInstance.setTab('withdrawals');
    fixture.detectChanges();

    const lines = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('ul[aria-label="Retiros"] li p:nth-child(2)'))
      .map((p) => p.textContent!.replace(/\s+/g, ' ').trim());
    expect(lines.length).toBe(3);
    const titles = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('ul[aria-label="Retiros"] li p:nth-child(1)'))
      .map((p) => p.textContent!.trim());
    expect(titles.slice(0, 3)).toEqual(['Luis', 'Viejo', 'Depósito al banco']);
    expect(lines[2].startsWith('ana@x.com ·')).toBeTrue();
    expect(lines[2]).not.toContain('Depósito al banco');
    expect(lines[0].startsWith('Retiro del dueño · ana@x.com ·')).toBeTrue();
    expect(lines[1].startsWith('ana@x.com ·')).toBeTrue();
    fixture.destroy();
  });
});
