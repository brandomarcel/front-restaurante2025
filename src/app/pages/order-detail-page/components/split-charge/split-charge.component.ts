import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalInputDirective } from 'src/app/shared/directives/decimal-input.directive';
import {
  buildMultiplePaymentPayload, getPaymentValue, InvoicePaymentPayload, isPaymentMethodAlreadySelected, isTransferPayment,
  PAYMENT_REFERENCE_MAX_LENGTH, PaymentRow, roundMoney
} from 'src/app/shared/utils/payment.utils';

/**
 * «¿Cómo paga?» al cobrar una subcuenta. Llega marcado lo que eligió quien dividió la cuenta (a menudo
 * el mesero, antes de que paguen); quien cobra lo confirma o lo cambia, porque así se cuenta en su caja.
 */
@Component({
  selector: 'app-split-charge',
  standalone: true,
  imports: [CommonModule, FormsModule, DecimalInputDirective],
  templateUrl: './split-charge.component.html'
})
export class SplitChargeComponent implements OnChanges {
  @Input() total = 0;
  @Input() paymentMethods: any[] = [];
  /** Pagos guardados al dividir. */
  @Input() savedPayments: any[] = [];
  @Input() busy = false;
  @Output() charge = new EventEmitter<InvoicePaymentPayload[]>();
  @Output() dismiss = new EventEmitter<void>();

  readonly referenceMaxLength = PAYMENT_REFERENCE_MAX_LENGTH;
  rows: PaymentRow[] = [];
  private touched = false;

  ngOnChanges(changes: SimpleChanges): void {
    // Una recarga de la orden no debe borrar lo que ya se eligió.
    if (!this.touched && (changes['savedPayments'] || changes['paymentMethods'])) this.rows = this.initialRows();
  }

  /** Más de una forma de pago: filas con monto en lugar de los botones de un toque. */
  get isMixed(): boolean {
    return this.rows.length > 1;
  }

  /** Por qué todavía no se puede cobrar, o vacío. */
  get blockReason(): string {
    if (!this.rows.length) return 'Elige cómo paga para facturar.';
    if (this.rows.some((row) => roundMoney(row.amount) <= 0)) return 'Escribe cuánto paga con cada forma.';
    const difference = roundMoney(roundMoney(this.total) - this.rows.reduce((sum, row) => sum + roundMoney(row.amount), 0));
    if (difference > 0) return `Faltan $${difference.toFixed(2)} por asignar.`;
    if (difference < 0) return `Sobran $${Math.abs(difference).toFixed(2)} en los pagos.`;
    return buildMultiplePaymentPayload(this.paymentMethods, this.rows, this.total).error || '';
  }

  get canAddRow(): boolean {
    return this.rows.length > 0 && this.rows.length < this.paymentMethods.length;
  }

  label(method: any): string {
    return method?.description || method?.nombre || method?.name || '';
  }

  valueOf(method: any): string {
    return getPaymentValue(method);
  }

  isSelected(method: any): boolean {
    return this.rows.length === 1 && this.rows[0].method === getPaymentValue(method);
  }

  isUsed(method: any, exceptIndex: number): boolean {
    return isPaymentMethodAlreadySelected(this.paymentMethods, this.rows, getPaymentValue(method), exceptIndex);
  }

  isTransfer(row: PaymentRow): boolean {
    return isTransferPayment(this.paymentMethods, row.method);
  }

  pick(method: any): void {
    if (this.isSelected(method)) return;
    this.touched = true;
    this.rows = [{ method: getPaymentValue(method), amount: roundMoney(this.total), reference: '' }];
  }

  addRow(): void {
    const free = this.paymentMethods.find((method) => !this.isUsed(method, -1));
    if (!free) return;
    this.touched = true;
    this.rows.push({ method: getPaymentValue(free), amount: 0, reference: '' });
  }

  removeRow(index: number): void {
    this.touched = true;
    this.rows.splice(index, 1);
    if (this.rows.length === 1) this.rows[0].amount = roundMoney(this.total);
  }

  /** Completa con lo que falta al entrar a un monto vacío. */
  fillAmount(row: PaymentRow): void {
    if (roundMoney(row.amount) > 0) return;
    const others = this.rows.reduce((sum, item) => item === row ? sum : sum + roundMoney(item.amount), 0);
    row.amount = Math.max(0, roundMoney(roundMoney(this.total) - others));
    this.touched = true;
  }

  onEdit(): void {
    this.touched = true;
  }

  submit(): void {
    if (this.busy) return;
    const rows = this.rows.map((row) => this.isTransfer(row) ? row : { ...row, reference: '' });
    const result = buildMultiplePaymentPayload(this.paymentMethods, rows, this.total);
    if (!result.error) this.charge.emit(result.payments);
  }

  private initialRows(): PaymentRow[] {
    const rows = (this.savedPayments || [])
      .map((payment: any) => ({
        method: getPaymentValue(this.findSavedMethod(payment)),
        amount: roundMoney(payment?.amount ?? payment?.monto),
        reference: String(payment?.reference || '').trim()
      }))
      .filter((row) => !!row.method);
    // Un pago que ya no está en la lista deja la suma incompleta: mejor preguntar de nuevo.
    return rows.length === (this.savedPayments || []).length ? rows : [];
  }

  /** Lo guardado trae el nombre («Tarjeta de credito») y el código SRI, no el identificador de la opción. */
  private findSavedMethod(payment: any): any {
    const saved = normalize(payment?.payment_method || payment?.formas_de_pago || payment?.method);
    const code = String(payment?.payment_code || '').trim();
    return this.paymentMethods.find((method) => [method?.name, method?.description, method?.nombre].some((value) => !!saved && normalize(value) === saved))
      || this.paymentMethods.find((method) => !!code && [method?.codigo, method?.payment_code, method?.codigo_sri].some((value) => String(value ?? '').trim() === code));
  }
}

function normalize(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}
