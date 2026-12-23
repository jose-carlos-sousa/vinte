import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(process.cwd(), 'src/styles');

describe('design tokens', () => {
  it('keeps every colour value in tokens.css', () => {
    const offenders = readdirSync(dir)
      .filter((file) => file.endsWith('.css') && file !== 'tokens.css')
      .filter((file) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(readFileSync(join(dir, file), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
