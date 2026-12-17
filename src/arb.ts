import * as fc from "fast-check";

const constantFrom = <const T extends readonly [unknown, unknown, ...unknown[]]>(
  ...values: T
): fc.Arbitrary<T[number]> => {
  if (values.length < 2) throw new RangeError("arb.constantFrom() requires at least 2 values");
  return fc.constantFrom(...values);
};

export const arb = {
  anything: fc.anything, array: fc.array, asyncModelRun: fc.asyncModelRun,
  base64String: fc.base64String, bigInt: fc.bigInt, boolean: fc.boolean,
  commands: fc.commands, constantFrom, date: fc.date, dictionary: fc.dictionary,
  double: fc.double, emailAddress: fc.emailAddress, falsy: fc.falsy, float: fc.float,
  integer: fc.integer, json: fc.json, jsonValue: fc.jsonValue, letrec: fc.letrec,
  mapToConstant: fc.mapToConstant, maxSafeInteger: fc.maxSafeInteger, modelRun: fc.modelRun,
  nat: fc.nat, noShrink: fc.noShrink, object: fc.object, oneof: fc.oneof, option: fc.option,
  pre: fc.pre, record: fc.record, scheduledModelRun: fc.scheduledModelRun,
  scheduler: fc.scheduler, set: fc.uniqueArray, string: fc.string,
  stringMatching: fc.stringMatching, subarray: fc.subarray, tuple: fc.tuple,
  uint8Array: fc.uint8Array, uniqueArray: fc.uniqueArray, uuid: fc.uuid, webUrl: fc.webUrl,
} as const;
