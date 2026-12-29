import { of, Subject, throwError } from 'rxjs';
import { toast } from 'ngx-sonner';

import { OrderDetailPageComponent } from './order-detail-page.component';

/** Instancia sin render: cobrar y facturar una subcuenta. */
describe('Detalle de orden — invoiceSplit', () => {
  const payments = [{ formas_de_pago: 'CARD', monto: 10 }];
  const row: any = { name: 'SPL-1', total: 10 };
  let orderSplits: any;
  let block: string | null;
  let canCreate: boolean;
  let component: any;

  beforeEach(() => {
    spyOn(toast, 'error');
    spyOn(toast, 'info');
    spyOn(toast, 'success');
    block = null;
    canCreate = true;
    orderSplits = { emitInvoiceForSplit: jasmine.createSpy('emit').and.returnValue(of({ message: { emission: { status: 'AUTHORIZED' } } })) };
    const capabilities: any = {
      businessRole: 'Cajero', isEnabled: () => true, hasPermission: () => canCreate, getEmissionBlockMessage: () => block
    };
    const none: any = null;
    component = new OrderDetailPageComponent(none, none, none, none, none, orderSplits, none, none, capabilities, none, none);
    component.order = { name: 'ORD-1', status: 'Ingresada', items: [] };
    spyOn(component, 'fetch');
  });

  it('llama al servicio con los pagos confirmados y recarga la orden', () => {
    component.invoiceSplit({ row, payments });
    expect(orderSplits.emitInvoiceForSplit).toHaveBeenCalledOnceWith('SPL-1', payments);
    expect(component.fetch).toHaveBeenCalledWith('ORD-1');
    expect(component.splitActionLoadingName).toBe('');
  });

  it('no llama sin permiso', () => {
    canCreate = false;
    component.invoiceSplit({ row, payments });
    expect(orderSplits.emitInvoiceForSplit).not.toHaveBeenCalled();
  });

  it('no llama con la emisión bloqueada', () => {
    block = 'Plan vencido';
    component.invoiceSplit({ row, payments });
    expect(toast.error).toHaveBeenCalledWith('Plan vencido');
    expect(orderSplits.emitInvoiceForSplit).not.toHaveBeenCalled();
  });

  it('no llama si ya está facturada', () => {
    component.invoiceSplit({ row: { ...row, lite_invoice: 'FAC-1' }, payments });
    expect(orderSplits.emitInvoiceForSplit).not.toHaveBeenCalled();
  });

  it('no llama con otra emisión o una eliminación en curso', () => {
    const pending = new Subject<any>();
    orderSplits.emitInvoiceForSplit.and.returnValue(pending);
    component.invoiceSplit({ row, payments });
    component.invoiceSplit({ row: { name: 'SPL-2' }, payments });
    component.invoiceSplit({ row, payments });
    expect(orderSplits.emitInvoiceForSplit).toHaveBeenCalledTimes(1);
    pending.complete();
    component.splitDeleteLoadingName = 'SPL-3';
    component.invoiceSplit({ row, payments });
    expect(orderSplits.emitInvoiceForSplit).toHaveBeenCalledTimes(1);
  });

  it('si el backend falla muestra su mensaje, no recarga y permite reintentar', () => {
    orderSplits.emitInvoiceForSplit.and.returnValue(throwError(() => ({ error: { exception: 'ValidationError: Falló' } })));
    component.invoiceSplit({ row, payments });
    expect(toast.error).toHaveBeenCalled();
    expect(component.fetch).not.toHaveBeenCalled();
    expect(component.splitActionLoadingName).toBe('');
  });
});
