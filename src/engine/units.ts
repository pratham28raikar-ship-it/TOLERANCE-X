import type { LengthUnit } from '../types/engineering';

const TO_MM: Record<LengthUnit, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
};

export function convertLength(value: number, from: LengthUnit, to: LengthUnit): number {
  if (from === to) return value;
  const inMm = value * TO_MM[from];
  return inMm / TO_MM[to];
}

export function getUnitDecimals(unit: LengthUnit): number {
  switch (unit) {
    case 'in':
      return 4;
    case 'cm':
      return 4;
    case 'mm':
    default:
      return 3;
  }
}

export function formatDimension(value: number, unit: LengthUnit): string {
  const decimals = getUnitDecimals(unit);
  return value.toFixed(decimals);
}

export function formatSignedTolerance(value: number, unit: LengthUnit): string {
  const decimals = getUnitDecimals(unit);
  const formatted = value.toFixed(decimals);
  return value > 0 ? `+${formatted}` : formatted;
}
