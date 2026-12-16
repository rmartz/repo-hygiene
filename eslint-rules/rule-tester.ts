import { RuleTester } from '@typescript-eslint/rule-tester';
import { afterAll, describe, it } from 'vitest';

RuleTester.afterAll = afterAll;
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

/**
 * A RuleTester that parses cases as TypeScript modules, without type
 * information. A rule that needs types adds `parserOptions.project` pointing at
 * a fixtures tsconfig, as rmartz/personal-budget#766 does.
 */
export const ruleTester = new RuleTester();
