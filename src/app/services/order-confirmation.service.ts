import { Injectable, signal } from '@angular/core';
import { toast } from 'ngx-sonner';
import { Subject } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { CompanyCapabilitiesService } from '../core/services/company-capabilities.service';
import { FrappeErrorService } from '../core/services/frappe-error.service';
import { orderPlace, unconfirmedItems, waitingSince } from '../core/utils/order-confirmation';
import { OrdersService, VoidItemReason } from './orders.service';
import { PrintStationService } from './print-station.service';
import { RestaurantRealtimeService } from './restaurant-realtime.service';

const REMINDER_MS = 60_000;
const POLL_MS = 20_000;

/** Un solo aviso por orden en espera: el siguiente lo reemplaza y abrir la ventana lo quita. */
export const confirmToastId = (orderName: string) => `por-confirmar-${orderName}`;

/**
 * Pedidos «Por confirmar»: los de un mesero marcado en Usuarios esperan aquí hasta que Caja los
 * confirma. Mantiene la lista para cualquier pantalla (franja del layout), recuerda con sonido
 * mientras quede alguno y ejecuta confirmar o rechazar. El backend decide y evita duplicados.
 */
@Injectable({ providedIn: 'root' })
export class OrderConfirmationService {
  /** Órdenes con productos en espera, de la más antigua a la más nueva. */
  readonly orders = signal<any[]>([]);
  readonly dialogOpen = signal(false);
  /** Orden que se abrió desde su aviso o su tarjeta: va primero en la ventana. */
  readonly focused = signal('');
  /** Orden con una confirmación o rechazo en curso. */
  readonly busy = signal('');

  /** Sigue habiendo pedidos en espera y nadie los está revisando. */
  readonly reminder$ = new Subject<void>();
  /** Nombre de la orden que se confirmó o rechazó desde este equipo. */
  readonly resolved$ = new Subject<string>();

  private started = false;
  private connected = false;

  constructor(
    private api: OrdersService,
    private capabilities: CompanyCapabilitiesService,
    private realtime: RestaurantRealtimeService,
    private station: PrintStationService,
    private frappeError: FrappeErrorService
  ) {}

  get available(): boolean {
    return this.capabilities.canConfirmOrders;
  }

  /** Idempotente: lo llama el layout. */
  start(): void {
    if (this.started || !this.available) return;
    this.started = true;
    this.realtime.activate();
    this.realtime.events$.subscribe((event) => {
      if (event.event_type.startsWith('order.')) this.apply(event.data);
    });
    this.realtime.reconnected$.subscribe(() => this.load());
    this.realtime.connected$.subscribe((connected) => (this.connected = connected));
    setInterval(() => { if (!this.connected) this.load(); }, POLL_MS);
    setInterval(() => { if (this.orders().length && !this.dialogOpen()) this.reminder$.next(); }, REMINDER_MS);
    this.load();
  }

  load(): void {
    this.api.getOrdersToConfirm().subscribe({
      next: (rows) => this.orders.set(this.sort(rows.filter((row) => unconfirmedItems(row).length))),
      // La franja no debe estorbar si falla una consulta: la siguiente la corrige.
      error: () => undefined,
    });
  }

  openDialog(orderName = ''): void {
    this.focused.set(orderName);
    // El aviso ya cumplió; en celular taparía los botones de la ventana.
    this.orders().forEach((order) => toast.dismiss(confirmToastId(order.name)));
    this.dialogOpen.set(true);
    this.load();
  }

  closeDialog(): void {
    this.dialogOpen.set(false);
    this.focused.set('');
  }

  /**
   * Confirma lo que está a la vista (si el mesero agregó algo después, eso queda en espera) y saca la
   * comanda una sola vez: por este equipo, o por el que ya imprime solo.
   */
  confirm(order: any): void {
    const name = String(order?.name || '');
    if (!name || this.busy()) return;
    const items = unconfirmedItems(order).map((item) => String(item.name));
    if (!items.length) return;
    const where = orderPlace(order);
    this.busy.set(name);
    this.api.confirmOrderItems(name, items).pipe(finalize(() => this.busy.set(''))).subscribe({
      next: (res: any) => {
        const result = res?.message ?? {};
        this.apply(result.data);
        this.resolved$.next(name);
        if (!this.orders().length) this.closeDialog();
        if (!Number(result.confirmed)) {
          toast.info(`${where}: otra persona ya lo resolvió.`);
          return;
        }
        this.print(name, !!result.additional, Number(result.data?.addition_batch) || 0, !!result.auto_print, where);
      },
      error: (error) => {
        toast.error(`No se pudo confirmar · ${where}`, { description: this.frappeError.handle(error), duration: 15000 });
        this.load();
      },
    });
  }

  /** Rechaza los productos indicados; si no queda ninguno, el backend cancela la orden y libera la mesa. */
  reject(order: any, itemNames: string[], reason: VoidItemReason, comment: string, done: () => void): void {
    const name = String(order?.name || '');
    if (!name || !itemNames.length || this.busy()) return;
    this.busy.set(name);
    this.api.rejectOrderItems(name, itemNames, reason, comment).pipe(finalize(() => this.busy.set(''))).subscribe({
      next: (res: any) => {
        const result = res?.message ?? {};
        this.apply(result.data);
        this.resolved$.next(name);
        if (!this.orders().length) this.closeDialog();
        toast.success(result.cancelled
          ? `Pedido rechazado · ${orderPlace(order)}`
          : `${Number(result.rejected) === 1 ? 'Producto rechazado' : 'Productos rechazados'} · ${orderPlace(order)}`);
        done();
      },
      error: (error) => {
        toast.error('No se pudo rechazar', { description: this.frappeError.handle(error) });
        this.load();
      },
    });
  }

  private print(name: string, additional: boolean, batch: number, otherStation: boolean, where: string): void {
    const label = additional ? 'Comanda adicional' : 'Comanda';
    const printHere = () => this.station.printComanda(name, additional, () => this.station.openWindow(name, additional));
    if (this.station.autoPrintActive) {
      // Misma clave que el aviso en vivo: si ese ya la mandó, no sale otra.
      void this.station.autoPrint(name, additional, additional ? `${name}#${batch}` : name, where);
    } else if (!otherStation) {
      printHere();
    }
    toast.success(`Pedido confirmado · ${where}`, {
      description: otherStation || this.station.autoPrintActive ? `${label} enviada a la impresora de cocina` : undefined,
      duration: 15000,
      action: { label: 'Reimprimir', onClick: printHere },
    });
  }

  private apply(order: any): void {
    const name = String(order?.name || '');
    if (!name) return;
    const rest = this.orders().filter((row) => row.name !== name);
    if (!unconfirmedItems(order).length) {
      if (rest.length !== this.orders().length) this.orders.set(rest);
      return;
    }
    this.orders.set(this.sort([...rest, order]));
  }

  private sort(rows: any[]): any[] {
    return [...rows].sort((a, b) => (waitingSince(a) || 0) - (waitingSince(b) || 0));
  }
}
