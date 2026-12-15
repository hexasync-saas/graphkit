export type Rational = readonly [bigint, bigint];
export type Polynomial = Rational[];

export const absolute = (value: bigint) => value < 0n ? -value : value;
export function gcd(left: bigint, right: bigint): bigint {
  let a = absolute(left); let b = absolute(right);
  while (b !== 0n) { const remainder = a % b; a = b; b = remainder; }
  return a;
}
export function rational(numerator: bigint, denominator = 1n): Rational {
  if (numerator === 0n) return [0n, 1n];
  if (denominator < 0n) { numerator = -numerator; denominator = -denominator; }
  const factor = gcd(numerator, denominator);
  return [numerator / factor, denominator / factor];
}
export const subtract = (a: Rational, b: Rational): Rational => rational(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
export const multiply = (a: Rational, b: Rational): Rational => rational(a[0] * b[0], a[1] * b[1]);
export const divide = (a: Rational, b: Rational): Rational => rational(a[0] * b[1], a[1] * b[0]);
export function trim(polynomial: Polynomial): Polynomial {
  while (polynomial.length > 1 && polynomial[polynomial.length - 1]![0] === 0n) polynomial.pop();
  return polynomial;
}
export function remainder(dividend: Polynomial, divisor: Polynomial): Polynomial {
  const result: Polynomial = dividend.slice();
  while (result.length >= divisor.length && result[result.length - 1]![0] !== 0n) {
    const factor = divide(result[result.length - 1]!, divisor[divisor.length - 1]!);
    const offset = result.length - divisor.length;
    for (let i = 0; i < divisor.length; i++) result[i + offset] = subtract(result[i + offset]!, multiply(factor, divisor[i]!));
    trim(result);
  }
  return result;
}
/** Count distinct real roots with a Sturm chain, retaining even-multiplicity contacts. */
export function realRootCount(coefficients: readonly bigint[]): number {
  const polynomial = trim(coefficients.map(value => rational(value)));
  if (polynomial.length === 1) return 0;
  const derivative = trim(polynomial.slice(1).map((value, index) => multiply(value, rational(BigInt(index + 1)))));
  const chain: Polynomial[] = [polynomial, derivative];
  while (chain[chain.length - 1]!.length > 1) {
    const value = trim(remainder(chain[chain.length - 2]!, chain[chain.length - 1]!).map(item => [-item[0], item[1]]));
    if (value.length === 1 && value[0]![0] === 0n) break;
    chain.push(value);
  }
  const changes = (positiveInfinity: boolean) => {
    let previous = 0; let count = 0;
    for (const item of chain) {
      const leading = item[item.length - 1]![0];
      let sign = leading < 0n ? -1 : leading > 0n ? 1 : 0;
      if (!positiveInfinity && (item.length - 1) % 2) sign = -sign;
      if (sign && previous && sign !== previous) count++;
      if (sign) previous = sign;
    }
    return count;
  };
  return changes(false) - changes(true);
}
export function squarePolynomial(values: readonly bigint[]): bigint[] {
  const result: bigint[] = Array(2 * values.length - 1).fill(0n);
  for (let i = 0; i < values.length; i++) for (let j = 0; j < values.length; j++) result[i + j] = result[i + j]! + values[i]! * values[j]!;
  return result;
}
export function dyadicIntegers(values: readonly number[]): bigint[] {
  const bits = new DataView(new ArrayBuffer(8));
  const parts = values.map(value => {
    bits.setFloat64(0, value, false);
    const raw = bits.getBigUint64(0, false); const sign = raw >> 63n ? -1n : 1n;
    const exponent = Number((raw >> 52n) & 0x7ffn); const fraction = raw & ((1n << 52n) - 1n);
    return exponent === 0 ? { value: sign * fraction, exponent: -1074 } : { value: sign * ((1n << 52n) | fraction), exponent: exponent - 1075 };
  });
  let minimum = Infinity;
  for (const part of parts) if (part.value !== 0n) minimum = Math.min(minimum, part.exponent);
  if (!Number.isFinite(minimum)) minimum = 0;
  return parts.map(part => part.value === 0n ? 0n : part.value << BigInt(part.exponent - minimum));
}
