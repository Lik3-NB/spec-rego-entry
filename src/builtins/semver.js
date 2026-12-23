// L081-semver: semver.is_valid, semver.compare. Its row is in DESIGN.md "Leaves".
//
// Follows OPA v1.23.0's internal/semver/semver.go and v1/topdown/semver.go:
// - Optional single leading lowercase 'v' prefix.
// - Metadata after first '+' and pre-release after first '-' must match
//   ^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$.
// - Numeric pre-release identifiers cannot have leading zeros.
// - Major, minor, patch must be non-empty ASCII digits with no leading zeros
//   and must fit in a signed 64-bit integer (0..9223372036854775807).
// - Build metadata is ignored during comparison.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { quote } from '../core/text.js';

const META_RE = /^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/;
const DIGITS_RE = /^[0-9]+$/;
const MAX_INT64 = 9223372036854775807n;

function cutFirst(s, sep) {
  const idx = s.indexOf(sep);
  if (idx < 0) return [s, '', false];
  return [s.slice(0, idx), s.slice(idx + 1), true];
}

function isAllDecimals(s) {
  return s.length > 0 && DIGITS_RE.test(s);
}

function parseNumeric(s) {
  if (s === '' || !DIGITS_RE.test(s) || (s.length > 1 && s[0] === '0')) return null;
  const n = BigInt(s);
  return n <= MAX_INT64 ? n : null;
}

function validPreRelease(pre) {
  for (const id of pre.split('.')) {
    if (id.length > 1 && id[0] === '0' && isAllDecimals(id)) return false;
  }
  return true;
}

function parseSemver(input) {
  const stripped = input.startsWith('v') ? input.slice(1) : input;
  const [withoutMeta, metadata, foundMeta] = cutFirst(stripped, '+');
  if (foundMeta && !META_RE.test(metadata)) return null;

  const [core, preRelease, foundPre] = cutFirst(withoutMeta, '-');
  if (foundPre && (!META_RE.test(preRelease) || !validPreRelease(preRelease))) return null;

  const parts = core.split('.');
  if (parts.length !== 3) return null;

  const major = parseNumeric(parts[0]);
  const minor = parseNumeric(parts[1]);
  const patch = parseNumeric(parts[2]);
  if (major === null || minor === null || patch === null) return null;

  return { major, minor, patch, preRelease };
}

function cmpBigInt(a, b) {
  if (a > b) return 1;
  if (a < b) return -1;
  return 0;
}

function goAtoi(s) {
  const n = BigInt(s);
  return n <= MAX_INT64 ? n : 0n;
}

function comparePreRelease(aPre, bPre) {
  if (aPre === bPre) return 0;
  if (aPre === '') return 1;
  if (bPre === '') return -1;

  const aIds = aPre.split('.');
  const bIds = bPre.split('.');
  const len = Math.min(aIds.length, bIds.length);
  for (let i = 0; i < len; i += 1) {
    const a = aIds[i];
    const b = bIds[i];
    const aNum = isAllDecimals(a);
    const bNum = isAllDecimals(b);
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;
    const cmp = aNum ? cmpBigInt(goAtoi(a), goAtoi(b)) : cmpBigInt(a, b);
    if (cmp !== 0) return cmp;
  }
  return cmpBigInt(aIds.length, bIds.length);
}

function compareSemver(a, b) {
  const majorCmp = cmpBigInt(a.major, b.major);
  if (majorCmp !== 0) return majorCmp;
  const minorCmp = cmpBigInt(a.minor, b.minor);
  if (minorCmp !== 0) return minorCmp;
  const patchCmp = cmpBigInt(a.patch, b.patch);
  if (patchCmp !== 0) return patchCmp;
  return comparePreRelease(a.preRelease, b.preRelease);
}

function parseOrThrow(name, pos, str) {
  const parsed = parseSemver(str);
  if (parsed === null) {
    throw builtinError(name, `operand ${pos}: string ${quote(str)} is not a valid SemVer`);
  }
  return parsed;
}

function semverIsValid([value]) {
  return typeof value === 'string' && parseSemver(value) !== null;
}

function semverCompare([a, b]) {
  operandOf('semver.compare', 1, a, 'string');
  operandOf('semver.compare', 2, b, 'string');
  const vA = parseOrThrow('semver.compare', 1, a);
  const vB = parseOrThrow('semver.compare', 2, b);
  return num(String(compareSemver(vA, vB)));
}

defineBuiltin('semver.is_valid', { fn: semverIsValid });
defineBuiltin('semver.compare', { fn: semverCompare });
