import { isOwnedRendererPoint } from '@beehexa/workflow-designer-model/internal/renderer-point';

interface ProjectionSignature {
  readonly key: string;
  readonly token: string;
  readonly children: readonly ProjectionSignature[];
  readonly scalars: number;
  readonly depth: number;
}

const noPointChildren: readonly ProjectionSignature[] = [];

export type RendererProjectionSnapshot = ((input: unknown, owner?: object, scope?: 'ports') => string | undefined) & {
  readonly canReuse: (previous: unknown, current: unknown) => boolean;
  readonly isImmutable: (value: object) => boolean;
  readonly beginFrame: () => void;
  readonly finishFrame: () => void;
  readonly clear: () => void;
};

/** Exact structural interning, not hashing. Only the current projection retains signatures. */
export const createRendererProjectionSnapshot = (): RendererProjectionSnapshot => {
  let current = new Map<string, ProjectionSignature>();
  let previous = new Map<string, ProjectionSignature>();
  let immutable = new WeakMap<object, ProjectionSignature>();
  type Tuple = { readonly input: readonly unknown[]; readonly signature: ProjectionSignature };
  let projectionTuples = new WeakMap<object, Tuple>();
  let portTuples = new WeakMap<object, Tuple>();
  let nextToken = 0;

  const retained = (signature: ProjectionSignature): boolean => current.get(signature.key) === signature
    || previous.get(signature.key) === signature;
  const adopt = (signature: ProjectionSignature): void => {
    if (current.get(signature.key) === signature) return;
    current.set(signature.key, signature);
    for (const child of signature.children) adopt(child);
  };

  return Object.assign((input: unknown, owner?: object, scope?: 'ports'): string | undefined => {
    const tuples = scope === 'ports' ? portTuples : projectionTuples;
    const priorTuple = owner === undefined ? undefined : tuples.get(owner);
    // Owners identify renderer-created dense tuples, never borrowed caller arrays.
    if (Array.isArray(input) && priorTuple?.input.length === input.length && retained(priorTuple.signature)) {
      let matches = true;
      for (let index = 0; index < input.length; index++) {
        const value: unknown = input[index];
        if (!Object.is(value, priorTuple.input[index])
          || (value !== null && typeof value === 'object' && !immutable.has(value))) {
          matches = false;
          break;
        }
      }
      if (matches) {
        adopt(priorTuple.signature);
        return priorTuple.signature.token;
      }
    }
    if (owner !== undefined) tuples.delete(owner);
    let remaining = 200000;
    const active = new WeakSet<object>();
    const intern = (key: string, children: readonly ProjectionSignature[], scalars: number, depth: number): ProjectionSignature => {
      let signature = current.get(key) ?? previous.get(key);
      if (signature === undefined) {
        if (nextToken >= Number.MAX_SAFE_INTEGER) throw new Error('Uncacheable projection');
        signature = { key, token: `r${(nextToken++).toString(36)};`, children, scalars, depth };
        current.set(key, signature);
      } else adopt(signature);
      return signature;
    };
    const encode = (value: unknown, depth: number): string | ProjectionSignature => {
      const allowance = remaining;
      if (--remaining < 0 || depth > 64) throw new Error('Uncacheable projection');
      if (value === null) return 'l';
      if (value === undefined) return 'u';
      if (typeof value === 'string') return `s${value.length}:${value}`;
      if (typeof value === 'boolean') return value ? 't' : 'f';
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new Error('Uncacheable projection');
        return `n${Object.is(value, -0) ? '-0' : value};`;
      }
      if (typeof value !== 'object') throw new Error('Uncacheable projection');
      const known = immutable.get(value);
      if (known !== undefined && retained(known)) {
        // Each alias occurrence retains the ordinary traversal cost and deepest scalar.
        // A receipt proves immutable structure, not permission to exceed admission.
        remaining -= known.scalars - 1;
        if (remaining < 0 || depth + known.depth > 64) throw new Error('Uncacheable projection');
        adopt(known);
        return known;
      }
      if (isOwnedRendererPoint(value)) {
        // Same object/scalar charges and depth boundary as ordinary x/y admission.
        remaining -= 2;
        if (remaining < 0 || depth >= 64) throw new Error('Uncacheable projection');
        const signature = intern(
          `o{k1:xen${Object.is(value.x, -0) ? '-0' : value.x};k1:yen${Object.is(value.y, -0) ? '-0' : value.y};}`,
          noPointChildren,
          3, 1,
        );
        immutable.set(value, signature);
        return signature;
      }
      if (active.has(value)) throw new Error('Uncacheable projection');
      const array = Array.isArray(value);
      const prototype: unknown = Object.getPrototypeOf(value);
      if (prototype !== (array ? Array.prototype : Object.prototype) && prototype !== null) {
        throw new Error('Uncacheable projection');
      }
      active.add(value);
      const frozen = Object.isFrozen(value);
      let stable = frozen;
      let key = array ? prototype === null ? 'a0{' : 'a{' : prototype === null ? 'z{' : 'o{';
      const children: ProjectionSignature[] = [];
      let descendantDepth = 0;
      // Typed primitives, length-prefixed names, order, enumerability, holes and prototypes
      // remain exact. Child tokens denote previously compared exact structures.
      for (const name of Reflect.ownKeys(value)) {
        const descriptor = Object.getOwnPropertyDescriptor(value, name);
        if (typeof name !== 'string' || descriptor === undefined || !('value' in descriptor)) {
          throw new Error('Uncacheable projection');
        }
        const child: unknown = frozen ? descriptor.value : Reflect.get(value, name);
        const encoded = encode(child, depth + 1);
        descendantDepth = Math.max(descendantDepth, 1 + (typeof encoded === 'string' ? 0 : encoded.depth));
        key += `k${name.length}:${name}${descriptor.enumerable ? 'e' : 'h'}${typeof encoded === 'string' ? encoded : encoded.token}`;
        if (typeof encoded !== 'string') children.push(encoded);
        if (child !== null && typeof child === 'object' && !immutable.has(child)) stable = false;
      }
      active.delete(value);
      key += '}';
      const signature = intern(key, children, allowance - remaining, descendantDepth);
      // A frozen container alone cannot prove that nested render aliases are immutable.
      if (stable) immutable.set(value, signature);
      return signature;
    };
    try {
      // Owner-marked roots are renderer-created dense tuples, not borrowed arrays.
      // Their elements still undergo the complete descriptor/deep-immutability proof.
      let encoded: string | ProjectionSignature;
      if (owner !== undefined && Array.isArray(input)) {
        if (--remaining < 0) throw new Error('Uncacheable projection');
        let key = `t${input.length}{`;
        const children: ProjectionSignature[] = [];
        let descendantDepth = 0;
        for (let index = 0; index < input.length; index++) {
          const child = encode(input[index], 1);
          descendantDepth = Math.max(descendantDepth, 1 + (typeof child === 'string' ? 0 : child.depth));
          key += typeof child === 'string' ? child : child.token;
          if (typeof child !== 'string') children.push(child);
        }
        encoded = intern(`${key}}`, children, 200000 - remaining, descendantDepth);
      } else encoded = encode(input, 0);
      if (typeof encoded === 'string') return encoded;
      if (owner !== undefined && Array.isArray(input)) {
        let stable = true;
        for (let index = 0; index < input.length; index++) {
          const value: unknown = input[index];
          if (value !== null && typeof value === 'object' && !immutable.has(value)) {
            stable = false;
            break;
          }
        }
        if (stable) tuples.set(owner, { input, signature: encoded });
      }
      return encoded.token;
    } catch { return undefined; }
  }, {
    canReuse: (before: unknown, after: unknown): boolean => Object.is(before, after)
      || (before !== null && typeof before === 'object' && immutable.has(before)
        && after !== null && typeof after === 'object' && immutable.has(after)),
    isImmutable: (value: object): boolean => immutable.has(value),
    beginFrame: (): void => { previous = current; current = new Map(); },
    finishFrame: (): void => { previous.clear(); },
    clear: (): void => {
      current.clear(); previous.clear();
      immutable = new WeakMap(); projectionTuples = new WeakMap(); portTuples = new WeakMap();
    },
  });
};
