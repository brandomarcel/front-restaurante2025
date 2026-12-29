import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';

import { SplitChargeComponent } from './split-charge.component';

describe('SplitChargeComponent — «¿Cómo paga?» de una subcuenta', () => {
  /** Forma en que `PaymentsService` entrega el catálogo de Lite. */
  const methods = [
    { name: 'CASH', nombre: 'Efectivo', description: 'Efectivo', codigo: '01' },
    { name: 'DEBIT_CARD', nombre: 'Tarjeta de débito', description: 'Tarjeta de débito', codigo: '16' },
    { name: 'CARD', nombre: 'Tarjeta de crédito', description: 'Tarjeta de crédito', codigo: '19' },
    { name: 'TRANSFER', nombre: 'Transferencia o depósito', description: 'Transferencia o depósito', codigo: '20' },
    { name: 'CHECK', nombre: 'Cheque', description: 'Cheque', codigo: '20' }
  ];
  const saved = (payment_method: string, payment_code: string, amount = 10, extra: any = {}) =>
    ({ payment_method, payment_code, amount, ...extra });

  let fixture: ComponentFixture<SplitChargeComponent>;
  let emitted: any[];

  function open(savedPayments: any[] = [], paymentMethods: any[] = methods, total = 10): void {
    fixture = TestBed.createComponent(SplitChargeComponent);
    emitted = [];
    fixture.componentInstance.charge.subscribe((payments) => emitted.push(payments));
    set({ total, paymentMethods, savedPayments });
  }

  function set(inputs: Record<string, unknown>): void {
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    settle();
  }

  /** ngModel escribe el valor en el siguiente ciclo. */
  function settle(): void {
    fixture.detectChanges();
    if ((window as any).Zone?.current.get('FakeAsyncTestZoneSpec')) tick();
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent || '').replace(/\s+/g, ' ');
  const buttons = () => Array.from(el().querySelectorAll('button'));
  const button = (label: string) => buttons().find((b) => (b.textContent || '').trim() === label || b.getAttribute('aria-label') === label)!;
  const chargeButton = () => buttons().find((b) => /Cobrar y facturar|Facturando/.test(b.textContent || ''))!;
  const pressed = () => buttons().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent!.trim());
  const reference = () => el().querySelector<HTMLInputElement>('input[maxlength]');
  const amounts = () => Array.from(el().querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]'));
  const selects = () => Array.from(el().querySelectorAll('select'));
  const click = (label: string) => { button(label).click(); settle(); };
  const type = (input: HTMLInputElement, value: string) => { input.value = value; input.dispatchEvent(new Event('input')); settle(); };
  const charge = () => { chargeButton().click(); settle(); };

  for (const [name, payment, expected] of [
    ['tarjeta sin tilde', saved('Tarjeta de credito', '19'), 'Tarjeta de crédito'],
    ['transferencia bancaria (20) marca Transferencia, no Cheque', saved('Transferencia bancaria', '20'), 'Transferencia o depósito'],
    ['cheque', saved('Cheque', '20'), 'Cheque'],
    ['efectivo', saved('Efectivo', '01'), 'Efectivo']
  ] as const) {
    it(`marca lo guardado: ${name}`, () => {
      open([payment]);
      expect(pressed()).toEqual([expected]);
      expect(chargeButton().disabled).toBeFalse();
    });
  }

  it('cobra lo guardado tal cual, con el identificador de la opción', () => {
    open([saved('Tarjeta de credito', '19')]);
    charge();
    expect(emitted).toEqual([[{ formas_de_pago: 'CARD', monto: 10 }]]);
  });

  for (const [name, payments] of [
    ['una sola forma desconocida', [saved('Vale', '')]],
    ['una conocida y otra desconocida', [saved('Efectivo', '01', 5), saved('Vale', '', 5)]],
    ['sin pagos guardados', []]
  ] as const) {
    it(`sin marcar y bloqueado: ${name}`, () => {
      open([...payments]);
      expect(pressed()).toEqual([]);
      expect(text()).toContain('Elige cómo paga para facturar.');
      expect(chargeButton().disabled).toBeTrue();
      expect(button('Paga con dos formas')).toBeUndefined();
      fixture.componentInstance.submit();
      expect(emitted).toEqual([]);
    });
  }

  it('un toque cambia la forma por el total', () => {
    open([saved('Efectivo', '01')], methods, 12.35);
    click('Tarjeta de débito');
    expect(pressed()).toEqual(['Tarjeta de débito']);
    charge();
    expect(emitted).toEqual([[{ formas_de_pago: 'DEBIT_CARD', monto: 12.35 }]]);
  });

  for (const label of ['Transferencia o depósito', 'Cheque']) {
    it(`${label}: pide el número y lo envía recortado`, fakeAsync(() => {
      open();
      expect(reference()).toBeNull();
      click(label);
      type(reference()!, '  0001234  ');
      charge();
      expect(emitted[0]).toEqual([{ formas_de_pago: label === 'Cheque' ? 'CHECK' : 'TRANSFER', monto: 10, reference: '0001234' }]);
    }));
  }

  it('el número guardado se muestra y no se envía si se cambia a efectivo', fakeAsync(() => {
    open([saved('Transferencia bancaria', '20', 10, { reference: 'ABC' })]);
    expect(reference()!.value).toBe('ABC');
    click('Efectivo');
    expect(reference()).toBeNull();
    charge();
    expect(emitted[0]).toEqual([{ formas_de_pago: 'CASH', monto: 10 }]);
  }));

  it('dos formas: al cambiar en la lista a efectivo tampoco se envía el número', fakeAsync(() => {
    open([saved('Transferencia bancaria', '20', 6, { reference: 'ABC' }), saved('Tarjeta de credito', '19', 4)]);
    const select = selects()[0];
    select.value = 'CASH';
    select.dispatchEvent(new Event('change'));
    settle();
    charge();
    expect(emitted[0]).toEqual([{ formas_de_pago: 'CASH', monto: 6 }, { formas_de_pago: 'CARD', monto: 4 }]);
  }));

  it('dos formas: avisa monto vacío, completa lo que falta, faltan y sobran', fakeAsync(() => {
    open([saved('Efectivo', '01')]);
    click('Paga con dos formas');
    expect(text()).toContain('Paga con 2 formas');
    expect(text()).toContain('Escribe cuánto paga con cada forma.');
    expect(chargeButton().disabled).toBeTrue();

    type(amounts()[0], '6');
    amounts()[1].dispatchEvent(new Event('focus'));
    settle();
    expect(Number(amounts()[1].value)).toBe(4);
    expect(chargeButton().disabled).toBeFalse();

    type(amounts()[1], '3');
    expect(text()).toContain('Faltan $1.00 por asignar.');
    expect(chargeButton().disabled).toBeTrue();
    type(amounts()[1], '5.5');
    expect(text()).toContain('Sobran $1.50 en los pagos.');
    expect(chargeButton().disabled).toBeTrue();

    type(amounts()[1], '4');
    amounts()[1].dispatchEvent(new Event('focus'));
    charge();
    expect(emitted[0]).toEqual([{ formas_de_pago: 'CASH', monto: 6 }, { formas_de_pago: 'DEBIT_CARD', monto: 4 }]);
  }));

  it('dos formas: una opción ya usada queda deshabilitada en la otra fila', fakeAsync(() => {
    open([saved('Efectivo', '01')]);
    click('Paga con dos formas');
    const disabled = (select: HTMLSelectElement) => Array.from(select.options).filter((o) => o.disabled).map((o) => o.textContent!.trim());
    expect(disabled(selects()[0])).toEqual(['Tarjeta de débito']);
    expect(disabled(selects()[1])).toEqual(['Efectivo']);
  }));

  it('quitar una de las dos vuelve a un toque por el total', fakeAsync(() => {
    open([saved('Efectivo', '01', 6), saved('Tarjeta de credito', '19', 4)]);
    click('Quitar forma de pago 1');
    expect(pressed()).toEqual(['Tarjeta de crédito']);
    charge();
    expect(emitted[0]).toEqual([{ formas_de_pago: 'CARD', monto: 10 }]);
  }));

  it('una recarga no borra lo ya elegido', () => {
    open([saved('Efectivo', '01')]);
    click('Cheque');
    set({ savedPayments: [saved('Efectivo', '01')] });
    set({ paymentMethods: [...methods] });
    expect(pressed()).toEqual(['Cheque']);
  });

  it('sin tocar nada, se rellena cuando el catálogo llega después o cambia lo guardado', () => {
    open([saved('Tarjeta de credito', '19')], []);
    expect(pressed()).toEqual([]);
    expect(chargeButton().disabled).toBeTrue();
    set({ paymentMethods: methods });
    expect(pressed()).toEqual(['Tarjeta de crédito']);
    set({ savedPayments: [saved('Cheque', '20')] });
    expect(pressed()).toEqual(['Cheque']);
  });

  it('mientras factura todo queda deshabilitado y no emite', () => {
    open([saved('Efectivo', '01')]);
    set({ busy: true });
    expect(chargeButton().textContent).toContain('Facturando…');
    expect(chargeButton().disabled).toBeTrue();
    expect(el().querySelector('fieldset')!.disabled).toBeTrue();
    expect(button('Cancelar').disabled).toBeTrue();
    expect(button('Paga con dos formas').disabled).toBeTrue();
    charge();
    fixture.componentInstance.submit();
    expect(emitted).toEqual([]);
  });

  it('dos clics seguidos emiten una sola vez cuando el padre marca busy al primero', () => {
    open([saved('Efectivo', '01')]);
    fixture.componentInstance.charge.subscribe(() => set({ busy: true }));
    chargeButton().click();
    chargeButton().click();
    expect(emitted.length).toBe(1);
  });

  it('Cancelar avisa al padre', () => {
    open();
    const dismiss = jasmine.createSpy('dismiss');
    fixture.componentInstance.dismiss.subscribe(dismiss);
    click('Cancelar');
    expect(dismiss).toHaveBeenCalled();
  });
});
