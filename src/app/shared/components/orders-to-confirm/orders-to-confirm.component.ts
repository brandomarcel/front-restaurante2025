import { CommonModule } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { orderPlace, unconfirmedItems, waitingSince } from 'src/app/core/utils/order-confirmation';
import { OrderConfirmationService } from 'src/app/services/order-confirmation.service';
import { VoidItemReason } from 'src/app/services/orders.service';

const CLOCK_TICK_MS = 15_000;
/** Desde aquí la espera se marca en rojo: el cliente ya cree que su pedido está en marcha. */
const LATE_MINUTES = 5;

/**
 * Franja fija del layout («2 pedidos por confirmar») y la ventana donde Caja los confirma o rechaza.
 * Solo existe para quien puede confirmar; sin pedidos en espera no ocupa espacio.
 */
@Component({
  selector: 'app-orders-to-confirm',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './orders-to-confirm.component.html',
})
export class OrdersToConfirmComponent implements OnInit, OnDestroy {
  readonly reasons: { value: VoidItemReason; label: string }[] = [
    { value: 'unavailable', label: 'Se acabó o no está disponible' },
    { value: 'wrong_entry', label: 'Error al tomar el pedido' },
    { value: 'customer_changed', label: 'El cliente ya no lo quiere' },
    { value: 'other', label: 'Otro motivo' },
  ];

  readonly now = signal(Date.now());
  readonly count = computed(() => this.confirmation.orders().length);
  /** La orden abierta desde su aviso va primero; el resto, por antigüedad. */
  readonly visible = computed(() => {
    const focused = this.confirmation.focused();
    return [...this.confirmation.orders()].sort((a, b) => Number(b.name === focused) - Number(a.name === focused));
  });
  readonly oldestMinutes = computed(() => Math.max(0, ...this.confirmation.orders().map((order) => this.minutes(order))));

  /** Rechazo en curso: qué orden y qué productos. */
  rejecting: { order: string; items: string[]; label: string } | null = null;
  reason: VoidItemReason | null = null;
  comment = '';

  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(public confirmation: OrderConfirmationService, private capabilities: CompanyCapabilitiesService) {}

  ngOnInit(): void {
    this.confirmation.start();
    this.timer = setInterval(() => this.now.set(Date.now()), CLOCK_TICK_MS);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.confirmation.dialogOpen()) return;
    if (this.rejecting) this.cancelReject();
    else this.close();
  }

  get kitchenEnabled(): boolean {
    return this.capabilities.isEnabled('kitchen');
  }

  place = orderPlace;
  pending = unconfirmedItems;

  trackByName = (_: number, row: any) => row.name;

  minutes(order: any): number {
    const since = waitingSince(order);
    return Number.isFinite(since) ? Math.max(0, Math.floor((this.now() - since) / 60_000)) : 0;
  }

  waitLabel(minutes: number): string {
    return minutes < 1 ? 'Recién llegado' : `Espera ${minutes} min`;
  }

  isLate(minutes: number): boolean {
    return minutes >= LATE_MINUTES;
  }

  /** Ya había productos confirmados: lo que espera es un agregado. */
  isAddition(order: any): boolean {
    return (order?.items || []).some((item: any) => !item?.unconfirmed && !item?.voided);
  }

  orderType(order: any): string {
    return order?.order_type === 'Llevar' ? 'Para llevar' : order?.order_type === 'Domicilio' ? 'A domicilio' : '';
  }

  pendingTotal(order: any): number {
    return unconfirmedItems(order).reduce((sum, item) => sum + (Number(item?.total_amount) || 0), 0);
  }

  startReject(order: any, item?: any): void {
    const items = item ? [item] : unconfirmedItems(order);
    this.reason = null;
    this.comment = '';
    this.rejecting = {
      order: order.name,
      items: items.map((row) => String(row.name)),
      label: item ? `${item.qty} × ${item.item_name}` : (items.length === 1 ? 'este producto' : `los ${items.length} productos`),
    };
  }

  cancelReject(): void {
    this.rejecting = null;
  }

  get canReject(): boolean {
    return !!this.rejecting && !!this.reason && !this.confirmation.busy()
      && (this.reason !== 'other' || this.comment.trim().length >= 3);
  }

  confirmReject(order: any): void {
    if (!this.canReject || !this.rejecting || !this.reason) return;
    this.confirmation.reject(order, this.rejecting.items, this.reason, this.comment, () => this.cancelReject());
  }

  close(): void {
    this.cancelReject();
    this.confirmation.closeDialog();
  }
}
