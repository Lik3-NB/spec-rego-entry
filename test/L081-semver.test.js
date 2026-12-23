import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rego } from '../src/index.js';

const examples = JSON.parse(readFileSync(new URL('../examples/L081-semver.json', import.meta.url), 'utf8'));

let passed = 0;

function checkEval(label, opts, expect) {
  if (expect.result !== undefined) {
    const out = JSON.parse(rego(opts));
    const bindings = out[0]?.bindings ?? {};
    assert.deepEqual(bindings, expect.result[0], `${label}: unexpected bindings`);
  } else {
    assert.throws(
      () => rego(opts),
      (err) => {
        assert.equal(err.code, expect.error.code, `${label}: wrong error code`);
        assert.ok(
          err.message.includes(expect.error.contains),
          `${label}: message "${err.message}" missing "${expect.error.contains}"`,
        );
        return true;
      },
      `${label}: expected error`,
    );
  }
  passed += 1;
}

for (const ex of examples) {
  checkEval(
    ex.id,
    { modules: ex.modules, data: ex.data ?? '{}', query: ex.query, strict: ex.strict },
    ex.expect,
  );
}

const extraCases = [
  // Valid semver edge cases
  ['valid v-prefix', 'semver.is_valid("v1.2.3")', { x: true }],
  ['valid double v rejected', 'semver.is_valid("vv1.2.3")', { x: false }],
  ['valid uppercase V rejected', 'semver.is_valid("V1.2.3")', { x: false }],
  ['valid prerelease + metadata', 'semver.is_valid("1.0.0-alpha.1+build.123")', { x: true }],
  ['valid prerelease hyphen', 'semver.is_valid("1.0.0-x-y-z.--")', { x: true }],
  ['valid max int64', 'semver.is_valid("9223372036854775807.0.0")', { x: true }],
  ['invalid overflow int64', 'semver.is_valid("9223372036854775808.0.0")', { x: false }],
  ['invalid empty string', 'semver.is_valid("")', { x: false }],
  ['invalid two parts', 'semver.is_valid("1.2")', { x: false }],
  ['invalid four parts', 'semver.is_valid("1.2.3.4")', { x: false }],
  ['invalid plus in major', 'semver.is_valid("+1.2.3")', { x: false }],
  ['invalid negative major', 'semver.is_valid("-1.2.3")', { x: false }],
  ['invalid empty pre id', 'semver.is_valid("1.2.3-alpha..1")', { x: false }],
  ['invalid empty meta id', 'semver.is_valid("1.2.3+build..1")', { x: false }],
  ['invalid meta underscore', 'semver.is_valid("1.2.3+build_1")', { x: false }],
  ['invalid non-string array', 'semver.is_valid(["1.0.0"])', { x: false }],
  ['invalid non-string null', 'semver.is_valid(null)', { x: false }],
  ['invalid non-string bool', 'semver.is_valid(true)', { x: false }],
  // Compare edge cases
  ['cmp v-prefix equal', 'semver.compare("v1.2.3", "1.2.3")', { x: 0 }],
  ['cmp minor less', 'semver.compare("1.1.0", "1.2.0")', { x: -1 }],
  ['cmp patch greater', 'semver.compare("1.2.4", "1.2.3")', { x: 1 }],
  ['cmp prerelease < release', 'semver.compare("1.0.0-alpha", "1.0.0")', { x: -1 }],
  ['cmp release > prerelease', 'semver.compare("1.0.0", "1.0.0-rc.1")', { x: 1 }],
  ['cmp numeric < alpha', 'semver.compare("1.0.0-1", "1.0.0-alpha")', { x: -1 }],
  ['cmp alpha < beta', 'semver.compare("1.0.0-alpha", "1.0.0-beta")', { x: -1 }],
  ['cmp alpha < alpha.1', 'semver.compare("1.0.0-alpha", "1.0.0-alpha.1")', { x: -1 }],
  ['cmp alpha.1 < alpha.beta', 'semver.compare("1.0.0-alpha.1", "1.0.0-alpha.beta")', { x: -1 }],
  ['cmp alpha.2 < alpha.10', 'semver.compare("1.0.0-alpha.2", "1.0.0-alpha.10")', { x: -1 }],
  ['cmp beta.2 < beta.11', 'semver.compare("1.0.0-beta.2", "1.0.0-beta.11")', { x: -1 }],
  ['cmp beta.11 < rc.1', 'semver.compare("1.0.0-beta.11", "1.0.0-rc.1")', { x: -1 }],
  ['cmp metadata ignored with pre', 'semver.compare("1.0.0-alpha+001", "1.0.0-alpha+exp.sha")', { x: 0 }],
  ['cmp int64 max > 0', 'semver.compare("9223372036854775807.0.0", "0.0.0")', { x: 1 }],
  ['cmp numeric pre overflow -> 0', 'semver.compare("1.0.0-99999999999999999999", "1.0.0-1")', { x: -1 }],
];

for (const [label, expr, expectResult] of extraCases) {
  checkEval(
    label,
    { modules: [`package test\n\np := ${expr}\n`], data: '{}', query: 'data.test.p = x', strict: true },
    { result: [expectResult] },
  );
}

// Strict type error tests
checkEval(
  'compare operand 1 type error',
  { modules: ['package test\n\np := semver.compare(input.a, "1.0.0")\n'], data: '{}', input: '{"a": 1}', query: 'data.test.p = x', strict: true },
  { error: { code: 'eval_type_error', contains: 'semver.compare: operand 1 must be string but got number' } },
);
checkEval(
  'compare operand 2 type error',
  { modules: ['package test\n\np := semver.compare("1.0.0", input.b)\n'], data: '{}', input: '{"b": null}', query: 'data.test.p = x', strict: true },
  { error: { code: 'eval_type_error', contains: 'semver.compare: operand 2 must be string but got null' } },
);
checkEval(
  'compare non-strict undefined on invalid',
  { modules: ['package test\n\np := semver.compare("bad", "1.0.0")\n'], data: '{}', query: 'data.test.p = x', strict: false },
  { result: [{}] },
);

console.log(`L081-semver: ${passed}/${passed} assertions passed`);
