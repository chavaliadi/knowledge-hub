import { describe, expect, test } from 'bun:test';
import { scanContent } from './check-slop';

describe('scanContent', () => {
  test('passes clean code and explanatory comments', () => {
    const code = [
      'export function add(a: number, b: number): number {',
      '  // if the values overflow IEEE-754 limits, callers handle Infinity',
      '  return a + b;',
      '}',
    ].join('\n');

    const result = scanContent('packages/client/src/lib/math.ts', code);
    expect(result.violations).toEqual([]);
    expect(result.allowedCount).toBe(0);
  });

  test('flags console.log/debug/info outside logger.ts and allows them inside logger.ts', () => {
    const code = [
      'console.log("hi");',
      'console.debug("dbg");',
      'console.info("inf");',
      'console.error("err");',
    ].join('\n');

    const clientResult = scanContent('packages/client/src/app.ts', code);
    expect(clientResult.violations.map((v) => v.line)).toEqual([1, 2, 3]);
    expect(clientResult.violations.every((v) => v.rule === 'console')).toBe(true);

    const loggerResult = scanContent('packages/server/src/lib/logger.ts', code);
    expect(loggerResult.violations).toEqual([]);
  });

  test('flags explicit any forms without matching substrings', () => {
    const code = [
      'const company = "Acme";',
      'const a: any = 1;',
      'const b = value as any;',
      'const c = parse<any>(raw);',
      'const many: string[] = [];',
    ].join('\n');

    const result = scanContent('packages/server/src/routes/entries.ts', code);
    expect(result.violations.map((v) => [v.line, v.rule])).toEqual([
      [2, 'any'],
      [3, 'any'],
      [4, 'any'],
    ]);
  });

  test('requires explanation on @ts-ignore and @ts-expect-error', () => {
    const code = [
      '// @ts-ignore',
      '// @ts-expect-error',
      '// @ts-expect-error third-party type mismatch',
      '// @ts-ignore upstream declaration missing',
    ].join('\n');

    const result = scanContent('packages/client/src/lib/api.ts', code);
    expect(result.violations.map((v) => [v.line, v.rule])).toEqual([
      [1, 'ts-suppress'],
      [2, 'ts-suppress'],
    ]);
  });

  test('flags TODO, FIXME, and commented-out code statements', () => {
    const code = [
      '// TODO: clean up later',
      '// FIXME broken',
      '// import { foo } from "./bar";',
      '// const x = 1;',
      '// let y = 2;',
      '// return result;',
      '// if (ready) {',
      '// function helper() {}',
      '// await fetchData();',
    ].join('\n');

    const result = scanContent('packages/server/src/lib/example.ts', code);
    expect(result.violations.map((v) => v.rule)).toEqual([
      'todo',
      'todo',
      'commented-code',
      'commented-code',
      'commented-code',
      'commented-code',
      'commented-code',
      'commented-code',
      'commented-code',
    ]);
  });

  test('accepts and counts lines ending with // allow: <reason>', () => {
    const code = [
      'console.log("banner"); // allow: startup banner',
      'const x: any = 1; // allow:   ',
    ].join('\n');

    const result = scanContent('packages/client/src/main.ts', code);
    expect(result.allowedCount).toBe(1);
    expect(result.violations.map((v) => [v.line, v.rule])).toEqual([[2, 'any']]);
  });
});
