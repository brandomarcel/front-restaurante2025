import { ComponentFixture, fakeAsync, flush, TestBed, tick } from '@angular/core/testing';
import { toast } from 'ngx-sonner';
import { of, Subject, throwError } from 'rxjs';
import { OrdersService } from 'src/app/services/orders.service';
import { CancelOrderDialogComponent } from './cancel-order-dialog.component';

describe('CancelOrderDialogComponent', () => {
  let fixture: ComponentFixture<CancelOrderDialogComponent>;
  let component: CancelOrderDialogComponent;
  let api: jasmine.SpyObj<OrdersService>;
  let cancelled: number;
  let dismissed: number;
  let changed: number;
  const onChanged = () => changed++;

  beforeEach(() => {
    api = jasmine.createSpyObj<OrdersService>('OrdersService', ['cancelOrder']);
    api.cancelOrder.and.returnValue(of({}));
    spyOn(toast, 'success');
    spyOn(toast, 'error');
    cancelled = dismissed = changed = 0;
    window.addEventListener('facturada:restaurant-data-changed', onChanged);
    TestBed.configureTestingModule({
      imports: [CancelOrderDialogComponent],
      providers: [{ provide: OrdersService, useValue: api }],
    });
  });

  afterEach(() => window.removeEventListener('facturada:restaurant-data-changed', onChanged));

  function render(inputs: { paidTotal?: number; paidDetail?: string } = {}): void {
    fixture = TestBed.createComponent(CancelOrderDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('orderName', 'ORD-1');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    component.cancelled.subscribe(() => cancelled++);
    component.dismissed.subscribe(() => dismissed++);
    refresh();
  }
  function refresh(): void {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  }
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent!.replace(/\s+/g, ' ');
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.trim() === label)!;
  const confirmButton = () => button('Cancelar orden');
  function choose(value: string): void {
    const labels = component.reasons.map((r) => r.value);
    el().querySelectorAll<HTMLInputElement>('input[type=radio]')[labels.indexOf(value as any)].click();
    refresh();
  }
  function write(value: string): void {
    const area = el().querySelector('textarea')!;
    area.value = value;
    area.dispatchEvent(new Event('input'));
    refresh();
  }

  it('sin cobrar no pide motivo y confirma directo', fakeAsync(() => {
    render();
    expect(el().querySelector('input[type=radio]')).toBeNull();
    expect(text()).not.toContain('Devuelve');
    expect(confirmButton().disabled).toBeFalse();
    confirmButton().click();
    expect(api.cancelOrder).toHaveBeenCalledOnceWith('ORD-1', undefined, '');
    flush();
  }));

  it('cobrada muestra el monto a devolver y con qué se cobró', fakeAsync(() => {
    render({ paidTotal: 10, paidDetail: 'Efectivo $10.00' });
    expect(text()).toContain('Cancelar orden cobrada');
    expect(text()).toContain('Devuelve $10.00 al cliente');
    expect(text()).toContain('Se cobró con Efectivo $10.00.');
    flush();
  }));

  it('cobrada no confirma sin motivo', fakeAsync(() => {
    render({ paidTotal: 10 });
    expect(confirmButton().disabled).toBeTrue();
    component.confirm();
    expect(api.cancelOrder).not.toHaveBeenCalled();
    choose('wrong_entry');
    expect(confirmButton().disabled).toBeFalse();
    flush();
  }));

  it('con «Otro» exige 3 caracteres sin contar espacios alrededor', fakeAsync(() => {
    render({ paidTotal: 10 });
    choose('other');
    expect(confirmButton().disabled).toBeTrue();
    write('  ab   ');
    expect(confirmButton().disabled).toBeTrue();
    component.confirm();
    expect(api.cancelOrder).not.toHaveBeenCalled();
    write(' abc ');
    expect(confirmButton().disabled).toBeFalse();
    flush();
  }));

  it('envía motivo y comentario', fakeAsync(() => {
    render({ paidTotal: 10 });
    choose('quality');
    write('llegó frío');
    confirmButton().click();
    expect(api.cancelOrder).toHaveBeenCalledOnceWith('ORD-1', 'quality', 'llegó frío');
    flush();
  }));

  it('al terminar emite cancelled, avisa el cambio y recuerda la devolución', fakeAsync(() => {
    render({ paidTotal: 10 });
    choose('unavailable');
    confirmButton().click();
    expect(cancelled).toBe(1);
    expect(changed).toBe(1);
    expect(component.saving).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Orden cancelada. Devuelve $10.00 al cliente.');
    flush();
  }));

  it('ante error no emite, libera saving y muestra el mensaje de _server_messages', fakeAsync(() => {
    const raw = JSON.stringify([JSON.stringify({ message: 'La orden ya tiene <b>factura</b>.' })]);
    api.cancelOrder.and.returnValue(throwError(() => ({ error: { _server_messages: raw } })));
    render();
    confirmButton().click();
    refresh();
    expect(cancelled).toBe(0);
    expect(changed).toBe(0);
    expect(component.saving).toBeFalse();
    expect(confirmButton().disabled).toBeFalse();
    expect(toast.error).toHaveBeenCalledOnceWith('La orden ya tiene factura.');
    flush();
  }));

  it('doble confirmación envía una sola vez', fakeAsync(() => {
    const pending = new Subject<any>();
    api.cancelOrder.and.returnValue(pending);
    render();
    confirmButton().click();
    component.confirm();
    refresh();
    expect(api.cancelOrder).toHaveBeenCalledTimes(1);
    expect(button('Cancelando…').disabled).toBeTrue();
    expect(button('Volver').disabled).toBeTrue();
    pending.next({});
    pending.complete();
    expect(cancelled).toBe(1);
    flush();
  }));

  it('«Volver» emite dismissed sin llamar al servicio', fakeAsync(() => {
    render({ paidTotal: 10 });
    button('Volver').click();
    expect(dismissed).toBe(1);
    expect(api.cancelOrder).not.toHaveBeenCalled();
    flush();
  }));

  const closers: [string, () => void][] = [
    ['✕', () => el().querySelector<HTMLButtonElement>('button[aria-label="Cerrar"]')!.click()],
    ['fondo', () => el().querySelector<HTMLElement>('[role=dialog]')!.click()],
    ['Volver', () => button('Volver').click()],
  ];

  for (const [name, close] of closers) {
    it(`«${name}» cierra sin envío en curso, sin llamar al servicio`, fakeAsync(() => {
      render();
      close();
      expect(dismissed).toBe(1);
      expect(api.cancelOrder).not.toHaveBeenCalled();
      flush();
    }));

    it(`«${name}» no cierra mientras guarda y la respuesta sí llega`, fakeAsync(() => {
      const pending = new Subject<any>();
      api.cancelOrder.and.returnValue(pending);
      render();
      confirmButton().click();
      refresh();
      close();
      expect(dismissed).toBe(0);
      pending.next({});
      pending.complete();
      expect(cancelled).toBe(1);
      flush();
    }));

    it(`«${name}» vuelve a cerrar tras un error`, fakeAsync(() => {
      const pending = new Subject<any>();
      api.cancelOrder.and.returnValue(pending);
      render();
      confirmButton().click();
      refresh();
      pending.error({ message: 'sin conexión' });
      refresh();
      close();
      expect(dismissed).toBe(1);
      flush();
    }));
  }
});
