import * as fc from "fast-check";

export interface Arb {
  readonly anything: typeof fc.anything;
  readonly array: typeof fc.array;
  readonly asyncModelRun: typeof fc.asyncModelRun;
  readonly base64String: typeof fc.base64String;
  readonly bigInt: typeof fc.bigInt;
  readonly boolean: typeof fc.boolean;
  readonly commands: typeof fc.commands;
  readonly constantFrom: <const T extends readonly [unknown, unknown, ...unknown[]]>(
    ...values: T
  ) => fc.Arbitrary<T[number]>;
  readonly date: typeof fc.date;
  readonly dictionary: typeof fc.dictionary;
  readonly double: typeof fc.double;
  readonly emailAddress: typeof fc.emailAddress;
  readonly falsy: typeof fc.falsy;
  readonly float: typeof fc.float;
  readonly integer: typeof fc.integer;
  readonly json: typeof fc.json;
  readonly jsonValue: typeof fc.jsonValue;
  readonly letrec: typeof fc.letrec;
  readonly mapToConstant: typeof fc.mapToConstant;
  readonly maxSafeInteger: typeof fc.maxSafeInteger;
  readonly modelRun: typeof fc.modelRun;
  readonly nat: typeof fc.nat;
  readonly noShrink: typeof fc.noShrink;
  readonly object: typeof fc.object;
  readonly oneof: typeof fc.oneof;
  readonly option: typeof fc.option;
  readonly pre: typeof fc.pre;
  readonly record: typeof fc.record;
  readonly scheduledModelRun: typeof fc.scheduledModelRun;
  readonly scheduler: typeof fc.scheduler;
  readonly set: typeof fc.set;
  readonly string: typeof fc.string;
  readonly stringMatching: typeof fc.stringMatching;
  readonly subarray: typeof fc.subarray;
  readonly tuple: typeof fc.tuple;
  readonly uint8Array: typeof fc.uint8Array;
  readonly uniqueArray: typeof fc.uniqueArray;
  readonly uuid: typeof fc.uuid;
  readonly webUrl: typeof fc.webUrl;
}

const constantFrom: Arb["constantFrom"] = (...values) => {
  if (values.length < 2) throw new RangeError("arb.constantFrom() requires at least 2 values");
  return fc.constantFrom(...values);
};

export const arb: Arb = {
  anything: fc.anything, array: fc.array, asyncModelRun: fc.asyncModelRun,
  base64String: fc.base64String, bigInt: fc.bigInt, boolean: fc.boolean,
  commands: fc.commands, constantFrom, date: fc.date, dictionary: fc.dictionary,
  double: fc.double, emailAddress: fc.emailAddress, falsy: fc.falsy, float: fc.float,
  integer: fc.integer, json: fc.json, jsonValue: fc.jsonValue, letrec: fc.letrec,
  mapToConstant: fc.mapToConstant, maxSafeInteger: fc.maxSafeInteger, modelRun: fc.modelRun,
  nat: fc.nat, noShrink: fc.noShrink, object: fc.object, oneof: fc.oneof, option: fc.option,
  pre: fc.pre, record: fc.record, scheduledModelRun: fc.scheduledModelRun,
  scheduler: fc.scheduler, set: fc.set, string: fc.string,
  stringMatching: fc.stringMatching, subarray: fc.subarray, tuple: fc.tuple,
  uint8Array: fc.uint8Array, uniqueArray: fc.uniqueArray, uuid: fc.uuid, webUrl: fc.webUrl,
};
