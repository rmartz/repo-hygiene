import { bareBin } from './bare-bin.ts';

/** This repository's own ESLint rules, registered as the `local` plugin. */
export const localPlugin = {
  meta: { name: 'local' },
  rules: {
    'bare-bin': bareBin,
  },
};
