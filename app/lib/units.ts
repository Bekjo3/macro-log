const LB_PER_KG = 2.20462262;
const KG_PER_LB = 0.45359237;

export function lbToKg(lb: number): number {
  return Math.round(lb * KG_PER_LB * 100) / 100;
}

export function kgToLb(kg: number): number {
  return Math.round(kg * LB_PER_KG * 2) / 2;
}
