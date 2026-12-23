import { CASH_WITHDRAWAL_TYPES, cashWithdrawalSubtitle, cashWithdrawalType, cashWithdrawalTypeLabel } from './cash-withdrawal-types';

describe('Tipos de retiro de caja', () => {
  it('ofrece los cuatro valores que valida el backend, con su etiqueta', () => {
    expect(CASH_WITHDRAWAL_TYPES.map((t) => [t.value, t.label])).toEqual([
      ['Deposito', 'Depósito al banco'],
      ['Gasto', 'Pago de un gasto'],
      ['Propietario', 'Retiro del dueño'],
      ['Otro', 'Otro']
    ]);
  });

  it('solo Gasto y Otro exigen motivo escrito', () => {
    expect(CASH_WITHDRAWAL_TYPES.filter((t) => t.needsReason).map((t) => t.value)).toEqual(['Gasto', 'Otro']);
  });

  it('devuelve la etiqueta de cada valor conocido', () => {
    for (const type of CASH_WITHDRAWAL_TYPES) {
      expect(cashWithdrawalType(type.value)).toBe(type);
      expect(cashWithdrawalTypeLabel(type.value)).toBe(type.label);
    }
  });

  it('un valor desconocido o ausente no tiene tipo ni etiqueta', () => {
    for (const value of [undefined, null, '', 'deposito', 'Depósito al banco', 'Cualquiera', 3, {}]) {
      expect(cashWithdrawalType(value)).toBeNull();
      expect(cashWithdrawalTypeLabel(value)).toBe('');
    }
  });

  it('el subtítulo se omite cuando el motivo (reason o motivo) ya es el nombre del tipo', () => {
    for (const type of CASH_WITHDRAWAL_TYPES) {
      expect(cashWithdrawalSubtitle({ withdrawal_type: type.value, reason: type.label })).toBe('');
      expect(cashWithdrawalSubtitle({ withdrawal_type: type.value, motivo: `  ${type.label} ` })).toBe('');
    }
  });

  it('el subtítulo es la etiqueta cuando el motivo es distinto o no viene', () => {
    expect(cashWithdrawalSubtitle({ withdrawal_type: 'Deposito', reason: 'Papeleta 123' })).toBe('Depósito al banco');
    expect(cashWithdrawalSubtitle({ withdrawal_type: 'Gasto', motivo: 'Gas' })).toBe('Pago de un gasto');
    expect(cashWithdrawalSubtitle({ withdrawal_type: 'Propietario' })).toBe('Retiro del dueño');
  });

  it('sin tipo o con uno desconocido no hay subtítulo', () => {
    for (const row of [undefined, null, {}, { reason: 'Viejo' }, { withdrawal_type: 'NoExiste', reason: 'x' }]) {
      expect(cashWithdrawalSubtitle(row)).toBe('');
    }
  });
});
