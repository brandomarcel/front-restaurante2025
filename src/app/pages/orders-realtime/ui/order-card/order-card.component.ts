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

/** Versión móvil de una fila de Caja: mismos datos y acción principal que la tabla. */
@Component({
  selector: 'app-order-card',
  standalone: true,
  imports: [CommonModule, FontAwesomeModule, OrderProgressComponent],
  templateUrl: './order-card.component.html',
  styleUrl: './order-card.component.css'
})
export class OrderCardComponent {

  @Input({ required: true }) order!: OrderVM;
  @Input() allowActions = true;
  @Input() now = Date.now();

  @Output() open = new EventEmitter<OrderVM>();
  @Output() toPreparacion = new EventEmitter<OrderVM>();
  @Output() toLista = new EventEmitter<OrderVM>();
  @Output() toEntregado = new EventEmitter<OrderVM>();
  @Input() actionPending = false;
  @Output() goOrder = new EventEmitter<OrderVM>();
  /** Sin cocina no hay avances de cocina: el pedido se imprime y se cobra. */
  @Input() kitchenEnabled = true;
  @Output() printComanda = new EventEmitter<OrderVM>();

  /** Quien mira puede confirmar los pedidos de meseros. */
  @Input() canConfirm = false;
  @Output() review = new EventEmitter<OrderVM>();


  get group(): OrderGroup {
    return orderGroup(this.order, this.kitchenEnabled);
  }

  get summary(): string {
    return itemsSummary(this.order);
  }

  get isActive(): boolean {
    return !['CLOSED', 'CANCELLED'].includes(this.group);
  }

  /** Queda un paso de cocina por dar. */
  get canAdvance(): boolean {
    return this.kitchenEnabled && ['NEW', 'PREP', 'READY'].includes(this.group);
  }

  /** Productos que un mesero envió y Caja no confirma todavía. */
  get unconfirmed(): number {
    return unconfirmedItems(this.order).length;
  }

  /** Nada enviado aún: sin comanda ni avance de cocina. */
  get waiting(): boolean {
    return isWaitingConfirmation(this.order);
  }

  get headline(): string {
    return orderHeadline(this.order);
  }

  get typeLabel(): string {
    return orderTypeLabel(this.order);
  }

  /** Siguiente paso de cocina, con el mismo texto que la pantalla de cocina. */
  get nextAction(): string {
    return KITCHEN_NEXT_ACTION[kitchenStage(this.order)];
  }

  emitNext(): void {
    const stage = kitchenStage(this.order);
    if (stage === 'NEW') this.toPreparacion.emit(this.order);
    else if (stage === 'PREP') this.toLista.emit(this.order);
    else this.toEntregado.emit(this.order);
  }

  get invoiced(): boolean {
    return isInvoiced(this.order);
  }

  get wait(): string {
    return formatMinutes(orderAgeMinutes(this.order, this.now));
  }

  get isLate(): boolean {
    return isLateOrder(this.order, this.kitchenEnabled, this.now);
  }
}
