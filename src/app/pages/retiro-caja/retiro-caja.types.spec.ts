import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AlertService } from 'src/app/core/services/alert.service';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { CashWithdrawalType } from 'src/app/core/utils/cash-withdrawal-types';
import { CajasService } from 'src/app/services/cajas.service';
import { RetiroCajaComponent } from './retiro-caja.component';

describe('Caja — tipo de retiro', () => {
  let fixture: ComponentFixture<RetiroCajaComponent>;
  let component: RetiroCajaComponent;
  let cajas: any;
  let alerts: any;

  function setup(rows: any[] = []): void {
    localStorage.setItem('user', JSON.stringify({ email: 'ana@x.com' }));
    cajas = {
      verificarAperturaActiva: jasmine.createSpy('verificar').and.returnValue(
        of({ message: { apertura: { name: 'AP-1', status: 'Abierta' }, opening_amount: 40 } })),
      getDashboardMetrics: jasmine.createSpy('metrics').and.returnValue(of({ message: { data: { cash: { expected_cash: 90 } } } })),
      getCashWithdrawals: jasmine.createSpy('withdrawals').and.returnValue(of({ message: { data: rows } })),
      create_retiro_de_caja: jasmine.createSpy('create').and.returnValue(of({}))
    };
    alerts = {
      success: jasmine.createSpy('success'),
      error: jasmine.createSpy('error'),
      confirm: jasmine.createSpy('confirm').and.resolveTo({ isConfirmed: true })
    };
    TestBed.configureTestingModule({
      imports: [RetiroCajaComponent],
      providers: [
        provideRouter([]),
        { provide: CajasService, useValue: cajas },
        { provide: AlertService, useValue: alerts },
        { provide: CompanyCapabilitiesService, useValue: { isEnabled: () => true, hasPermission: () => true } }
      ]
    });
    fixture = TestBed.createComponent(RetiroCajaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const el = (): HTMLElement => fixture.nativeElement;
  const typeButtons = () => Array.from(el().querySelectorAll<HTMLButtonElement>('[role="group"] button'));
  const submitButton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;

  async function register(type: CashWithdrawalType, reason: string, amount = 12.5): Promise<void> {
    component.setType(type);
    component.retiro.motivo = reason;
    component.retiro.monto = amount;
    component.registrarRetiro();
    await fixture.whenStable();
  }

  afterEach(() => localStorage.removeItem('user'));

  it('sin tipo no se puede registrar, aunque haya monto y motivo', async () => {
    setup();
    component.retiro.monto = 5;
    component.retiro.motivo = 'Compra de pan';
    expect(component.canSubmit).toBeFalse();
    component.registrarRetiro();
    await fixture.whenStable();
    expect(alerts.confirm).not.toHaveBeenCalled();
    expect(cajas.create_retiro_de_caja).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(submitButton().disabled).toBeTrue();
  });

  for (const type of ['Gasto', 'Otro'] as CashWithdrawalType[]) {
    it(`${type}: el motivo es obligatorio y los espacios no cuentan`, async () => {
      setup();
      component.retiro.monto = 5;
      component.setType(type);
      expect(component.canSubmit).toBeFalse();
      component.retiro.motivo = '   ';
      expect(component.canSubmit).toBeFalse();
      component.registrarRetiro();
      await fixture.whenStable();
      expect(cajas.create_retiro_de_caja).not.toHaveBeenCalled();
      component.retiro.motivo = 'Gas';
      expect(component.canSubmit).toBeTrue();
    });
  }

  for (const type of ['Deposito', 'Propietario'] as CashWithdrawalType[]) {
    it(`${type}: el motivo es opcional`, () => {
      setup();
      component.retiro.monto = 5;
      component.setType(type);
      expect(component.canSubmit).toBeTrue();
    });
  }

  it('con tipo pero sin monto no se puede registrar', () => {
    setup();
    component.setType('Deposito');
    expect(component.canSubmit).toBeFalse();
  });

  const cases: [CashWithdrawalType, string, string, string][] = [
    ['Deposito', '', 'Depósito al banco', 'Depósito al banco'],
    ['Deposito', '  Papeleta 123 ', 'Papeleta 123', 'Depósito al banco: Papeleta 123'],
    ['Propietario', '   ', 'Retiro del dueño', 'Retiro del dueño'],
    ['Propietario', 'Luis', 'Luis', 'Retiro del dueño: Luis'],
    ['Gasto', ' Gas a Juan ', 'Gas a Juan', 'Pago de un gasto: Gas a Juan'],
    ['Otro', 'Cambio de billetes', 'Cambio de billetes', 'Otro: Cambio de billetes']
  ];

  for (const [type, written, reason, description] of cases) {
    it(`${type} con motivo "${written}": payload exacto y texto de confirmación`, async () => {
      setup();
      await register(type, written);
      expect(cajas.create_retiro_de_caja.calls.allArgs()).toEqual([[
        { cash_opening: 'AP-1', amount: 12.5, withdrawal_type: type, reason }
      ]]);
      expect(alerts.confirm).toHaveBeenCalledOnceWith(
        `Retirar 12.50 por "${description}". Un retiro registrado no se puede eliminar.`,
        'Confirmar retiro'
      );
    });
  }

  it('tras registrar limpia tipo, motivo y monto y recarga', async () => {
    setup();
    await register('Gasto', 'Gas');
    expect(component.retiro.tipo).toBe('');
    expect(component.retiro.motivo).toBe('');
    expect(component.retiro.monto).toBe(0);
    expect(component.selectedType).toBeNull();
    expect(component.saving).toBeFalse();
    expect(cajas.verificarAperturaActiva).toHaveBeenCalledTimes(2);
    fixture.detectChanges();
    expect(typeButtons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'false']);
  });

  it('si el backend rechaza, conserva tipo, motivo y monto', async () => {
    setup();
    cajas.create_retiro_de_caja.and.returnValue(throwError(() => ({ status: 500 })));
    await register('Gasto', 'Gas');
    expect(component.retiro.tipo).toBe('Gasto');
    expect(component.retiro.motivo).toBe('Gas');
    expect(component.retiro.monto).toBe(12.5);
    expect(component.saving).toBeFalse();
    expect(alerts.error).toHaveBeenCalled();
  });

  it('si no se confirma, conserva el tipo elegido y no envía', async () => {
    setup();
    alerts.confirm.and.resolveTo({ isConfirmed: false });
    await register('Deposito', '');
    expect(cajas.create_retiro_de_caja).not.toHaveBeenCalled();
    expect(component.retiro.tipo).toBe('Deposito');
    expect(component.saving).toBeFalse();
  });

  it('los botones marcan con aria-pressed el tipo elegido y cambian la etiqueta del motivo', () => {
    setup();
    const label = () => el().querySelector('label[for="motivo"]')!.textContent!.trim();
    const placeholder = () => el().querySelector<HTMLInputElement>('#motivo')!.placeholder;
    expect(typeButtons().map((b) => b.textContent!.trim()))
      .toEqual(['Depósito al banco', 'Pago de un gasto', 'Retiro del dueño', 'Otro']);
    expect(typeButtons().every((b) => b.type === 'button' && b.getAttribute('aria-pressed') === 'false')).toBeTrue();
    expect(label()).toBe('Motivo');
    expect(placeholder()).toBe('Elige primero a dónde va el dinero');

    typeButtons()[0].click();
    fixture.detectChanges();
    expect(component.retiro.tipo).toBe('Deposito');
    expect(typeButtons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
    expect(label()).toBe('Detalle (opcional)');
    expect(placeholder()).toBe('N.º de papeleta o banco (opcional)');

    typeButtons()[1].click();
    fixture.detectChanges();
    expect(typeButtons().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false']);
    expect(label()).toBe('Motivo');
    expect(placeholder()).toBe('Qué se pagó y a quién');
    expect(cajas.create_retiro_de_caja).not.toHaveBeenCalled();
  });

  it('la lista muestra la etiqueta del tipo y tolera retiros antiguos o desconocidos', () => {
    setup([
      { name: 'R1', cash_opening: 'AP-1', amount: 10, reason: 'Hielo', withdrawal_type: 'Gasto', user: 'ana@x.com' },
      { name: 'R2', cash_opening: 'AP-1', amount: 5, reason: 'Viejo', user: 'ana@x.com' },
      { name: 'R3', cash_opening: 'AP-1', amount: 2, reason: 'Raro', withdrawal_type: 'NoExiste', user: 'ana@x.com' }
    ]);
    const lines = Array.from(el().querySelectorAll('ul li div p:nth-child(2)'))
      .map((p) => p.textContent!.replace(/\s+/g, ' ').trim());
    expect(lines.length).toBe(3);
    expect(lines[0]).toContain('· Pago de un gasto · ana@x.com');
    for (const line of lines.slice(1)) {
      expect(line.split('·').length).toBe(2);
      expect(line).toContain('· ana@x.com');
      expect(line).not.toMatch(/undefined|null|NoExiste/);
    }
  });

  it('en la lista: motivo igual al tipo sale una vez; distinto, título y etiqueta; antiguo, solo motivo', () => {
    setup([
      { name: 'R1', cash_opening: 'AP-1', amount: 10, reason: 'Depósito al banco', withdrawal_type: 'Deposito', user: 'ana@x.com' },
      { name: 'R2', cash_opening: 'AP-1', amount: 5, reason: 'Luis', withdrawal_type: 'Propietario', user: 'ana@x.com' },
      { name: 'R3', cash_opening: 'AP-1', amount: 2, reason: 'Viejo', user: 'ana@x.com' }
    ]);
    const items = Array.from(el().querySelectorAll('ul li > div'))
      .map((div) => div.textContent!.replace(/\s+/g, ' ').trim());
    expect(items.length).toBe(3);
    const times = (text: string, part: string) => text.split(part).length - 1;
    expect(times(items[0], 'Depósito al banco')).toBe(1);
    expect(items[1].startsWith('Luis ')).toBeTrue();
    expect(items[1]).toContain('· Retiro del dueño · ana@x.com');
    expect(times(items[1], 'Retiro del dueño')).toBe(1);
    expect(items[2].startsWith('Viejo ')).toBeTrue();
    expect(times(items[2], '·')).toBe(1);
  });
});
