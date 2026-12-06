// SC-L04A — pure versioned data boundary. No I/O, fiscal defaults or coercion.
export const SC_VERSION = 1 as const;
export type BaseUnit =
  | { kind: 'money'; currency: string }
  | { kind: 'measure'; dimension: 'count'|'mass'|'volume'|'length'|'area'|'duration'|'ratio'; symbol: string };
export type Unit = BaseUnit | {kind:'rate'; numerator:BaseUnit; denominator:BaseUnit};
export type Provenance = { sourceId: string; detail: string };
export type Value =
  | { state: 'confirmed'|'estimated'; decimal: string; provenance: Provenance }
  | { state: 'unknown'; reason: string };
export type Variable = { id: string; unit: Unit; value: Value };
export type Conversion = { id: string; from: Unit; to: Unit; factor: string; provenance: Provenance; asOf: string };
export type Inputs = { version: 1; variables: Variable[]; conversions: Conversion[] };
export const fail = (code: string): never => { throw new Error('SC:' + code); };
export function record(value: unknown, keys: readonly string[]): Record<string,unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Object.getPrototypeOf(value) !== Object.prototype) return fail('OBJECT');
  const o = value as Record<string,unknown>;
  if (Reflect.ownKeys(o).length !== keys.length || keys.some(k => !Object.prototype.hasOwnProperty.call(o,k))) return fail('FIELDS');
  return o;
}
export function list(value: unknown, limit = 500): unknown[] {
  if (!Array.isArray(value) || value.length > limit || Object.keys(value).length !== value.length) return fail('LIST');
  return value;
}
export function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value) || ['constructor','prototype','__proto__'].includes(value)) return fail('ID');
  return value;
}
export function description(value: unknown): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 512 || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) return fail('TEXT');
  return value;
}
export function decimal(value: unknown): string {
  if (typeof value !== 'string' || value.length > 98 || !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$/.test(value) || value === '-0') return fail('DECIMAL');
  const [integer,fraction=''] = value.replace('-','').split('.');
  if (integer.length > 48 || fraction.length > 48) return fail('DECIMAL_BOUND');
  return value;
}
const dimensions = new Set(['count','mass','volume','length','area','duration','ratio']);
function baseUnit(value: unknown): BaseUnit {
  if (!value || typeof value !== 'object') return fail('UNIT');
  if ((value as {kind?:unknown}).kind === 'money') {
    const o=record(value,['kind','currency']);
    if (typeof o.currency !== 'string' || !/^[A-Z]{3}$/.test(o.currency)) return fail('CURRENCY');
    return {kind:'money',currency:o.currency};
  }
  const o=record(value,['kind','dimension','symbol']);
  if (o.kind !== 'measure' || typeof o.dimension !== 'string' || !dimensions.has(o.dimension)) return fail('UNIT');
  const symbol=identifier(o.symbol);
  return {kind:'measure',dimension:o.dimension as Extract<BaseUnit,{kind:'measure'}>['dimension'],symbol};
}
export function unit(value:unknown):Unit {
  if(value && typeof value==='object' && (value as {kind?:unknown}).kind==='rate'){
    const o=record(value,['kind','numerator','denominator']);
    const numerator=baseUnit(o.numerator),denominator=baseUnit(o.denominator);
    if(unitKey(numerator)===unitKey(denominator) || denominator.kind==='money' || (denominator.kind==='measure'&&denominator.dimension==='ratio'))return fail('RATE_UNIT');
    return {kind:'rate',numerator,denominator};
  }
  return baseUnit(value);
}
export function unitKey(u:Unit):string {
  if(u.kind==='rate')return 'rate:'+unitKey(u.numerator)+'/'+unitKey(u.denominator);
  return u.kind==='money'?'money:'+u.currency:u.dimension+':'+u.symbol;
}
function dimensionKey(u:Unit):string {
  if(u.kind==='rate')return 'rate:'+dimensionKey(u.numerator)+'/'+dimensionKey(u.denominator);
  return u.kind==='money'?'money':u.dimension;
}
export function provenance(value: unknown): Provenance {
  const o=record(value,['sourceId','detail']);
  return {sourceId:identifier(o.sourceId),detail:description(o.detail)};
}
export function parseValue(value: unknown): Value {
  if (!value || typeof value !== 'object') return fail('VALUE');
  if ((value as {state?:unknown}).state === 'unknown') {
    const o=record(value,['state','reason']); return {state:'unknown',reason:description(o.reason)};
  }
  const o=record(value,['state','decimal','provenance']);
  if (o.state!=='confirmed' && o.state!=='estimated') return fail('STATE');
  return {state:o.state,decimal:decimal(o.decimal),provenance:provenance(o.provenance)};
}
function date(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return fail('DATE');
  const d=new Date(value+'T00:00:00.000Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==value) return fail('DATE');
  return value;
}
export function parseInputs(value: unknown): Inputs {
  const o=record(value,['version','variables','conversions']);
  if (o.version!==SC_VERSION) return fail('VERSION');
  const ids=new Set<string>();
  const unique=(v:unknown)=>{const id=identifier(v); if(ids.has(id)) return fail('DUP_ID'); ids.add(id); return id;};
  const variables=list(o.variables).map(v=>{const x=record(v,['id','unit','value']);return {id:unique(x.id),unit:unit(x.unit),value:parseValue(x.value)};});
  const pairs=new Set<string>();
  const conversions=list(o.conversions,100).map(v=>{
    const x=record(v,['id','from','to','factor','provenance','asOf']);
    const from=unit(x.from),to=unit(x.to),factor=decimal(x.factor);
    if (dimensionKey(from)!==dimensionKey(to) || unitKey(from)===unitKey(to)) return fail('CONVERSION_DIMENSION');
    if (factor==='0'||factor.startsWith('-')) return fail('CONVERSION_FACTOR');
    const key=unitKey(from)+'>'+unitKey(to); if(pairs.has(key)) return fail('DUP_CONVERSION'); pairs.add(key);
    return {id:unique(x.id),from,to,factor,provenance:provenance(x.provenance),asOf:date(x.asOf)};
  });
  return {version:SC_VERSION,variables,conversions};
}
