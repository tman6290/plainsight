import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  canonicalSha256Hex,
  sha256Hex,
  utf8Bytes,
} from "./canonical.js";

// Vectors from RFC 8785 (JSON Canonicalization Scheme).

describe("canonicalJson, RFC 8785", () => {
  // The section 3.2.2 input, parsed from JSON text as a receiver would.
  // Backslashes are doubled here because this is a JavaScript string literal.
  const rfcExampleJson =
    '{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],' +
    '"string":"\\u20ac$\\u000F\\u000aA\'\\u0042\\u0022\\u005c\\\\\\"\\/",' +
    '"literals":[null,true,false]}';

  it("matches the section 3.2.2 serialisation example", () => {
    const input: unknown = JSON.parse(rfcExampleJson);
    const expected =
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],' +
      '"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}';
    expect(canonicalJson(input)).toBe(expected);
  });

  it("produces the section 3.2.4 UTF-8 bytes for that example", () => {
    const input: unknown = JSON.parse(rfcExampleJson);
    const hex = Array.from(utf8Bytes(canonicalJson(input)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(" ");
    expect(hex).toBe(
      "7b 22 6c 69 74 65 72 61 6c 73 22 3a 5b 6e 75 6c 6c 2c 74 72 " +
        "75 65 2c 66 61 6c 73 65 5d 2c 22 6e 75 6d 62 65 72 73 22 3a " +
        "5b 33 33 33 33 33 33 33 33 33 2e 33 33 33 33 33 33 33 2c 31 " +
        "65 2b 33 30 2c 34 2e 35 2c 30 2e 30 30 32 2c 31 65 2d 32 37 " +
        "5d 2c 22 73 74 72 69 6e 67 22 3a 22 e2 82 ac 24 5c 75 30 30 " +
        "30 66 5c 6e 41 27 42 5c 22 5c 5c 5c 5c 5c 22 2f 22 7d",
    );
  });

  it("sorts property names by UTF-16 code units (section 3.2.3)", () => {
    const input = JSON.parse(
      String.raw`{
        "€": "Euro Sign",
        "\r": "Carriage Return",
        "דּ": "Hebrew Letter Dalet With Dagesh",
        "1": "One",
        "😀": "Emoji: Grinning Face",
        "\u0080": "Control",
        "ö": "Latin Small Letter O With Diaeresis"
      }`,
    );
    const values = Object.values(
      JSON.parse(canonicalJson(input)) as Record<string, string>,
    );
    // "1" is an integer-like key, which JavaScript objects list first, so
    // compare the order in the serialised text instead.
    const text = canonicalJson(input);
    const order = [
      "Carriage Return",
      "One",
      "Control",
      "Latin Small Letter O With Diaeresis",
      "Euro Sign",
      "Emoji: Grinning Face",
      "Hebrew Letter Dalet With Dagesh",
    ];
    const positions = order.map((value) => text.indexOf(value));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(values).toHaveLength(order.length);
  });

  it("sorts nested objects and keeps array order", () => {
    expect(canonicalJson({ b: [3, 1, 2], a: { d: 1, c: 2 } })).toBe(
      '{"a":{"c":2,"d":1},"b":[3,1,2]}',
    );
  });

  it("emits no whitespace", () => {
    expect(canonicalJson({ a: [1, { b: null }] })).toBe('{"a":[1,{"b":null}]}');
  });

  // Appendix B: IEEE 754 double (hex) and its expected text.
  const numberVectors: Array<[string, string]> = [
    ["0000000000000000", "0"],
    ["8000000000000000", "0"],
    ["0000000000000001", "5e-324"],
    ["8000000000000001", "-5e-324"],
    ["7fefffffffffffff", "1.7976931348623157e+308"],
    ["ffefffffffffffff", "-1.7976931348623157e+308"],
    ["4340000000000000", "9007199254740992"],
    ["c340000000000000", "-9007199254740992"],
    ["4430000000000000", "295147905179352830000"],
    ["44b52d02c7e14af5", "9.999999999999997e+22"],
    ["44b52d02c7e14af6", "1e+23"],
    ["44b52d02c7e14af7", "1.0000000000000001e+23"],
    ["444b1ae4d6e2ef4e", "999999999999999700000"],
    ["444b1ae4d6e2ef4f", "999999999999999900000"],
    ["444b1ae4d6e2ef50", "1e+21"],
    ["3eb0c6f7a0b5ed8c", "9.999999999999997e-7"],
    ["3eb0c6f7a0b5ed8d", "0.000001"],
    ["41b3de4355555553", "333333333.3333332"],
    ["41b3de4355555554", "333333333.33333325"],
    ["41b3de4355555555", "333333333.3333333"],
    ["41b3de4355555556", "333333333.3333334"],
    ["41b3de4355555557", "333333333.33333343"],
    ["becbf647612f3696", "-0.0000033333333333333333"],
    ["43143ff3c1cb0959", "1424953923781206.2"],
  ];

  it.each(numberVectors)(
    "serialises the double %s as %s (appendix B)",
    (hex, expected) => {
      const view = new DataView(new ArrayBuffer(8));
      view.setBigUint64(0, BigInt(`0x${hex}`));
      expect(canonicalJson(view.getFloat64(0))).toBe(expected);
    },
  );

  it("refuses NaN and the infinities (appendix B)", () => {
    expect(() => canonicalJson(Number.NaN)).toThrow(TypeError);
    expect(() => canonicalJson({ a: [Number.POSITIVE_INFINITY] })).toThrow(
      TypeError,
    );
  });

  it("refuses undefined and functions in place of dropping them", () => {
    expect(() => canonicalJson(undefined)).toThrow(TypeError);
    expect(() => canonicalJson({ a: undefined })).toThrow(TypeError);
    expect(() => canonicalJson({ a: () => 1 })).toThrow(TypeError);
  });

  it("gives the same bytes whatever the key order of the input", async () => {
    const one = {
      v: 1,
      pu_id: "SIM-00129",
      text: "Ẹ káàbọ̀",
      language_hint: "yo",
    };
    const two = {
      language_hint: "yo",
      text: "Ẹ káàbọ̀",
      pu_id: "SIM-00129",
      v: 1,
    };
    expect(canonicalJson(one)).toBe(canonicalJson(two));
    expect(await canonicalSha256Hex(one)).toBe(await canonicalSha256Hex(two));
  });
});

describe("sha256Hex", () => {
  it("matches the FIPS 180 vectors", async () => {
    expect(await sha256Hex(utf8Bytes(""))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex(utf8Bytes("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("accepts an ArrayBuffer", async () => {
    expect(await sha256Hex(utf8Bytes("abc").buffer)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
