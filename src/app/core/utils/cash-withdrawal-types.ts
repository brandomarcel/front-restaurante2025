/** A dónde fue el dinero retirado de la caja. Los valores los valida el backend; la contabilidad elige la cuenta con ellos. */
export type CashWithdrawalType = 'Deposito' | 'Gasto' | 'Propietario' | 'Otro';

export interface CashWithdrawalTypeOption {
  value: CashWithdrawalType;
  label: string;
  hint: string;
  /** El motivo escrito es obligatorio cuando el tipo solo no explica en qué se usó el dinero. */
  needsReason: boolean;
}

export const CASH_WITHDRAWAL_TYPES: readonly CashWithdrawalTypeOption[] = [
  { value: 'Deposito', label: 'Depósito al banco', hint: 'N.º de papeleta o banco (opcional)', needsReason: false },
  { value: 'Gasto', label: 'Pago de un gasto', hint: 'Qué se pagó y a quién', needsReason: true },
  { value: 'Propietario', label: 'Retiro del dueño', hint: 'Quién lo recibe (opcional)', needsReason: false },
  { value: 'Otro', label: 'Otro', hint: 'Explica para qué es', needsReason: true }
];

export function cashWithdrawalType(value: unknown): CashWithdrawalTypeOption | null {
  return CASH_WITHDRAWAL_TYPES.find((type) => type.value === value) ?? null;
}

/** Etiqueta para el subtítulo de un retiro; vacía si el motivo guardado ya es el nombre del tipo. */
export function cashWithdrawalSubtitle(row: any): string {
  const label = cashWithdrawalTypeLabel(row?.withdrawal_type);
  return label === String(row?.reason ?? row?.motivo ?? '').trim() ? '' : label;
}

export function cashWithdrawalTypeLabel(value: unknown): string {
  return cashWithdrawalType(value)?.label ?? '';
}
