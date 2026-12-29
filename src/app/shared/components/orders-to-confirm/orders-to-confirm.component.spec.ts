import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { OrderConfirmationService } from 'src/app/services/order-confirmation.service';
import { OrdersToConfirmComponent } from './orders-to-confirm.component';

describe('Franja y ventana «Pedidos por confirmar»', () => {
  let fixture: ComponentFixture<OrdersToConfirmComponent>;
  let confirmation: any;
  let kitchen: boolean;

  /** Fecha local «hace N minutos», como la manda el backend. */
  const ago = (minutes: number) => {
    const d = new Date(Date.now() - minutes * 60_000 - 2_000);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  const item = (name: string, minutes = 0, extra: any = {}) =>
    ({ name, item_name: `Plato ${name}`, qty: 1, total_amount: 2.5, kitchen_status: 'Por confirmar', unconfirmed: true, requested_at: ago(minutes), ...extra });
  const order = (name: string, items: any[]) => ({ name, status: 'Ingresada', table_name: name, items });

  beforeEach(() => {
    kitchen = true;
    confirmation = {
      orders: signal<any[]>([]), dialogOpen: signal(false), focused: signal(''), busy: signal(''),
      start: jasmine.createSpy('start'),
      openDialog: jasmine.createSpy('openDialog').and.callFake(() => confirmation.dialogOpen.set(true)),
      closeDialog: jasmine.createSpy('closeDialog').and.callFake(() => confirmation.dialogOpen.set(false)),
      confirm: jasmine.createSpy('confirm'),
      reject: jasmine.createSpy('reject'),
    };
  });

  function render(orders: any[], open = false): void {
    TestBed.configureTestingModule({
      imports: [OrdersToConfirmComponent],
      providers: [
        { provide: OrderConfirmationService, useValue: confirmation },
        { provide: CompanyCapabilitiesService, useValue: { isEnabled: (f: string) => f === 'kitchen' && kitchen } },
      ],
    });
    confirmation.orders.set(orders);
    confirmation.dialogOpen.set(open);
    fixture = TestBed.createComponent(OrdersToConfirmComponent);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent || '').replace(/\s+/g, ' ');
  const buttons = () => Array.from(el().querySelectorAll('button'));
  const button = (label: string) => buttons().find((b) => (b.textContent || '').trim().startsWith(label)) as HTMLButtonElement;
  const click = (label: string) => { button(label).click(); fixture.detectChanges(); };
  const escape = () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); fixture.detectChanges(); };

  it('arranca el servicio y sin pedidos no hay franja', () => {
    render([]);
    expect(confirmation.start).toHaveBeenCalled();
    expect(buttons().length).toBe(0);
    expect(text().trim()).toBe('');
  });

  it('usa singular y plural y la franja abre la ventana', () => {
    render([order('1', [item('a')])]);
    expect(text()).toContain('1 pedido por confirmar');
    expect(text()).toContain('Recién llegado');
    confirmation.orders.set([order('1', [item('a')]), order('2', [item('b')])]);
    fixture.detectChanges();
    expect(text()).toContain('2 pedidos por confirmar');
    buttons()[0].click();
    expect(confirmation.openDialog).toHaveBeenCalled();
  });

  it('marca la espera larga desde 5 minutos', () => {
    render([order('1', [item('a', 4)])]);
    expect(buttons()[0].classList).not.toContain('bg-danger-600');
    confirmation.orders.set([order('1', [item('a', 5)])]);
    fixture.detectChanges();
    expect(buttons()[0].classList).toContain('bg-danger-600');
    expect(text()).toContain('Espera 5 min');
  });

  it('«Quitar» no aparece con un solo producto en espera', () => {
    render([order('1', [item('a')])], true);
    expect(button('Quitar')).toBeUndefined();
    confirmation.orders.set([order('1', [item('a'), item('b')])]);
    fixture.detectChanges();
    expect(buttons().filter((b) => b.textContent?.trim() === 'Quitar').length).toBe(2);
  });

  it('muestra «Agregado» solo si ya había productos confirmados', () => {
    render([order('1', [item('a')])], true);
    expect(text()).not.toContain('Agregado');
    confirmation.orders.set([order('1', [{ name: 'z', item_name: 'Previo', qty: 1, kitchen_status: 'Pendiente', unconfirmed: false }, item('a')])]);
    fixture.detectChanges();
    expect(text()).toContain('Agregado');
    expect(text()).not.toContain('Previo');
  });

  it('confirma desde el botón principal, deshabilitado mientras hay una operación', () => {
    const pending = order('1', [item('a'), item('b')]);
    render([pending], true);
    expect(button('Confirmar e imprimir').textContent).toContain('$5.00');
    click('Confirmar e imprimir');
    expect(confirmation.confirm).toHaveBeenCalledOnceWith(pending);
    confirmation.busy.set('1');
    fixture.detectChanges();
    expect(button('Confirmando').disabled).toBeTrue();
    expect(button('Rechazar').disabled).toBeTrue();
  });

  it('exige motivo y, con «Otro», detalle de 3 letras o más', () => {
    render([order('1', [item('a'), item('b')])], true);
    click('Rechazar');
    expect(text()).toContain('¿Por qué no aceptas los 2 productos?');
    const reject = () => button('Rechazar');
    expect(reject().disabled).toBeTrue();
    const radios = el().querySelectorAll<HTMLInputElement>('input[type="radio"]');
    radios[3].click();
    fixture.detectChanges();
    expect(reject().disabled).toBeTrue();
    const area = el().querySelector('textarea')!;
    const type = (value: string) => { area.value = value; area.dispatchEvent(new Event('input')); fixture.detectChanges(); };
    type('  ab ');
    expect(reject().disabled).toBeTrue();
    type('abc');
    expect(reject().disabled).toBeFalse();
    reject().click();
    expect(confirmation.reject).toHaveBeenCalledOnceWith(jasmine.objectContaining({ name: '1' }), ['a', 'b'], 'other', 'abc', jasmine.any(Function));
  });

  it('«Quitar» rechaza solo ese producto, sin exigir detalle en los motivos fijos', () => {
    render([order('1', [item('a'), item('b')])], true);
    (el().querySelector('[aria-label="Quitar Plato b"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    el().querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    fixture.detectChanges();
    click('Rechazar');
    expect(confirmation.reject.calls.mostRecent().args.slice(1, 4)).toEqual([['b'], 'unavailable', '']);
    // done() vuelve a las acciones normales.
    confirmation.reject.calls.mostRecent().args[4]();
    fixture.detectChanges();
    expect(button('Confirmar e imprimir')).toBeDefined();
  });

  it('Escape primero sale del rechazo y después cierra la ventana', () => {
    render([order('1', [item('a')])], true);
    click('Rechazar');
    escape();
    expect(confirmation.closeDialog).not.toHaveBeenCalled();
    expect(button('Confirmar e imprimir')).toBeDefined();
    escape();
    expect(confirmation.closeDialog).toHaveBeenCalledTimes(1);
    expect(el().querySelector('[role="dialog"]')).toBeNull();
  });

  it('pone primero la orden abierta desde su aviso', () => {
    confirmation.focused.set('2');
    render([order('1', [item('a', 10)]), order('2', [item('b')])], true);
    expect(el().querySelector('article')!.textContent).toContain('Mesa 2');
  });

  it('el texto cambia sin la función «kitchen»', () => {
    kitchen = false;
    render([], true);
    expect(text()).toContain('La comanda se imprime cuando los confirmes.');
    expect(text()).toContain('No queda ningún pedido por confirmar.');
  });

  it('con «kitchen» dice que Cocina los recibe al confirmar', () => {
    render([], true);
    expect(text()).toContain('Cocina los recibe cuando los confirmes.');
  });
});
