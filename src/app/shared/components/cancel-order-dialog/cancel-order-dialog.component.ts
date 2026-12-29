import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toast } from 'ngx-sonner';
import { finalize } from 'rxjs/operators';
import { OrdersService, VoidItemReason } from 'src/app/services/orders.service';

/**
 * Confirma la cancelación de una orden. Sin cobrar solo pide confirmar; si ya se cobró exige motivo
 * y recuerda cuánto devolver, porque el cobro deja de contar en Caja. El backend vuelve a validar.
 */
@Component({
  selector: 'app-cancel-order-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './cancel-order-dialog.component.html',
})
export class CancelOrderDialogComponent {
  @Input({ required: true }) orderName!: string;
  /** Total ya cobrado; 0 si la orden no tiene pago guardado. */
  @Input() paidTotal = 0;
  /** Con qué se cobró, p. ej. «Efectivo $10.00». */
  @Input() paidDetail = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() dismissed = new EventEmitter<void>();

  readonly reasons: { value: VoidItemReason; label: string }[] = [
    { value: 'customer_changed', label: 'El cliente ya no lo quiere' },
    { value: 'wrong_entry', label: 'Error al tomar el pedido' },
    { value: 'unavailable', label: 'Se acabó o no está disponible' },
    { value: 'quality', label: 'Devuelto por calidad' },
    { value: 'other', label: 'Otro motivo' },
  ];

  reason: VoidItemReason | null = null;
  comment = '';
  saving = false;

  constructor(private orders: OrdersService) {}

  get isPaid(): boolean {
    return this.paidTotal > 0;
  }

  get canConfirm(): boolean {
    if (this.saving) return false;
    if (!this.isPaid) return true;
    return !!this.reason && (this.reason !== 'other' || this.comment.trim().length >= 3);
  }

  /** Mientras se envía no se cierra: el detalle no se enteraría del resultado. */
  dismiss(): void {
    if (!this.saving) this.dismissed.emit();
  }

  confirm(): void {
    if (!this.canConfirm) return;
    this.saving = true;
    this.orders.cancelOrder(this.orderName, this.reason ?? undefined, this.comment)
      .pipe(finalize(() => (this.saving = false)))
      .subscribe({
        next: () => {
          toast.success(this.isPaid ? `Orden cancelada. Devuelve $${this.paidTotal.toFixed(2)} al cliente.` : 'Orden cancelada.');
          window.dispatchEvent(new CustomEvent('facturada:restaurant-data-changed'));
          this.cancelled.emit();
        },
        error: (error) => {
          const body = error?.error;
          toast.error(body?._server_messages ? this.readServerMessage(body._server_messages) : (error?.message || 'No se pudo cancelar la orden.'));
        },
      });
  }

  private readServerMessage(raw: string): string {
    try {
      const first = JSON.parse(JSON.parse(raw)[0]);
      return String(first?.message || 'No se pudo cancelar la orden.').replace(/<[^>]+>/g, '');
    } catch { return 'No se pudo cancelar la orden.'; }
  }
}
