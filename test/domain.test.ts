import assert from "node:assert/strict";
import { test } from "node:test";
import { domainAndParents, findSelfOrParent, normaliseDomain } from "../src/domain.js";
import { InvalidDomainError } from "../src/errors.js";
import { levenshtein } from "../src/levenshtein.js";

test("normaliseDomain strips scheme, www, path, port, query and case", () => {
  const cases: [string, string][] = [
    ["example.com", "example.com"],
    ["  Example.COM  ", "example.com"],
    ["https://www.example.com/path?q=1#x", "example.com"],
    ["http://user:pw@Sub.Example.com:8443/", "sub.example.com"],
    ["//example.com/a", "example.com"],
    ["www.example.com.", "example.com"],
    ["example.com:443", "example.com"],
    ["www.www.example.com", "www.example.com"],
  ];
  for (const [input, want] of cases) assert.equal(normaliseDomain(input), want, input);
});

test("normaliseDomain converts IDN to punycode", () => {
  assert.equal(normaliseDomain("münchen.de"), "xn--mnchen-3ya.de");
  assert.equal(normaliseDomain("https://BÜCHER.example/"), "xn--bcher-kva.example");
});

test("normaliseDomain keeps www when it is the registrable label", () => {
  assert.equal(normaliseDomain("www.com"), "www.com");
});

test("normaliseDomain rejects invalid input", () => {
  for (const bad of ["", "   ", "localhost", "exa mple.com", "-bad.com", "bad-.com", "1.2.3.4", "[::1]", "a..com", "example.123", "http://"]) {
    assert.throws(() => normaliseDomain(bad), InvalidDomainError, JSON.stringify(bad));
  }
  assert.throws(() => normaliseDomain(`${"a".repeat(64)}.com`), InvalidDomainError);
});

test("domainAndParents lists the domain then each parent", () => {
  assert.deepEqual(domainAndParents("a.b.example.com"), ["a.b.example.com", "b.example.com", "example.com", "com"]);
});

test("findSelfOrParent returns the most specific match", () => {
  const list = new Set(["example.com", "b.example.com"]);
  assert.equal(findSelfOrParent("a.b.example.com", list), "b.example.com");
  assert.equal(findSelfOrParent("example.com", list), "example.com");
  assert.equal(findSelfOrParent("notexample.com", list), undefined);
});

test("levenshtein distance", () => {
  assert.equal(levenshtein("opensea", "opensea"), 0);
  assert.equal(levenshtein("opensea", "opensae"), 2);
  assert.equal(levenshtein("opensea", "opnsea"), 1);
  assert.equal(levenshtein("", "abc"), 3);
  assert.equal(levenshtein("kitten", "sitting"), 3);
});
