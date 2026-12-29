import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { isWaitingConfirmation, unconfirmedItems } from 'src/app/core/utils/order-confirmation';
import { OrderVM } from 'src/app/services/realtime-orders.service';
import {
  KITCHEN_NEXT_ACTION, OrderGroup, formatMinutes, isInvoiced, isLateOrder, itemsSummary, kitchenStage, orderAgeMinutes,
  orderGroup, orderHeadline, orderTypeLabel
} from '../order-status.utils';
import { OrderProgressComponent } from '../order-progress/order-progress.component';

@Component({
  selector: 'app-order-table',
  standalone: true,
  imports: [CommonModule, FontAwesomeModule, OrderProgressComponent],
  templateUrl: './order-table.component.html',
  styleUrl: './order-table.component.css'
})
export class OrderTableComponent {

  @Input() orders: OrderVM[] = [];
  @Input() allowActions = true;
  /** Reloj compartido del padre para el tiempo de espera (evita un timer por fila). */
  @Input() now = Date.now();

  @Output() open = new EventEmitter<OrderVM>();
  @Output() toPreparacion = new EventEmitter<OrderVM>();
  @Output() toLista = new EventEmitter<OrderVM>();
  @Output() toEntregado = new EventEmitter<OrderVM>();
  /** Pedidos con un avance de cocina en curso. */
  @Input() pendingOrderNames: string[] = [];
  @Output() goOrder = new EventEmitter<OrderVM>();
  /** Sin cocina no hay avances de cocina: el pedido se imprime y se cobra. */
  @Input() kitchenEnabled = true;
  @Output() printComanda = new EventEmitter<OrderVM>();

  /** Quien mira puede confirmar los pedidos de meseros. */
  @Input() canConfirm = false;
  @Output() review = new EventEmitter<OrderVM>();
  /** Nada enviado aún: sin comanda ni avance de cocina. */
  readonly waiting = isWaitingConfirmation;

  readonly invoiced = isInvoiced;
  readonly headline = orderHeadline;
  readonly typeLabel = orderTypeLabel;

  trackByName = (_: number, o: OrderVM) => o.name;

  group(o: OrderVM): OrderGroup {
    return orderGroup(o, this.kitchenEnabled);
  }

  readonly summary = itemsSummary;

  /** Solo las órdenes en curso muestran espera; las cerradas muestran la hora. */
  isActive(o: OrderVM): boolean {
    return !['CLOSED', 'CANCELLED'].includes(this.group(o));
  }

  /** Queda un paso de cocina por dar. */
  canAdvance(o: OrderVM): boolean {
    return this.kitchenEnabled && ['NEW', 'PREP', 'READY'].includes(this.group(o));
  }

  /** Productos que un mesero envió y Caja no confirma todavía. */
  unconfirmed(o: OrderVM): number {
    return unconfirmedItems(o).length;
  }

  /** Siguiente paso de cocina, con el mismo texto que la pantalla de cocina. */
  nextAction(o: OrderVM): string {
    return KITCHEN_NEXT_ACTION[kitchenStage(o)];
  }

  emitNext(o: OrderVM): void {
    const stage = kitchenStage(o);
    if (stage === 'NEW') this.toPreparacion.emit(o);
    else if (stage === 'PREP') this.toLista.emit(o);
    else this.toEntregado.emit(o);
  }

  isPending(o: OrderVM): boolean {
    return this.pendingOrderNames.includes(o.name);
  }

  wait(o: OrderVM): string {
    return formatMinutes(orderAgeMinutes(o, this.now));
  }

  isLate(o: OrderVM): boolean {
    return isLateOrder(o, this.kitchenEnabled, this.now);
  }

  getSriBadge(status?: string): string {
    const value = String(status ?? '').toLowerCase();
    if (!value || value.includes('sin factura')) return 'bg-muted text-muted-foreground';
    if (value.includes('autor')) return 'bg-success-500/15 text-success-700 ';
    if (value.includes('error') || value.includes('rechaz')) return 'bg-danger-500/15 text-danger-700 ';
    return 'bg-warning-500/15 text-warning-700 ';
  }
}
