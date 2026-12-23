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

describe('themes', () => {
  const tokens = readFileSync(join(dir, 'tokens.css'), 'utf8');
  const names = (selector: string) => {
    const block = tokens.slice(tokens.indexOf(`${selector} {`));
    return [...block.slice(0, block.indexOf('}')).matchAll(/^\s*(--[\w-]+):\s*(?:#|rgb)/gm)]
      .map((match) => match[1])
      .sort();
  };

  it('gives light and dark the same set of colours', () => {
    expect(names(":root[data-theme='dark']")).toEqual(names(':root'));
  });

  it('has a single action colour, not several aliases', () => {
    const aliases = readdirSync(dir).filter((file) =>
      /var\(--(lime|blue|green|navy|coral|gold)\b/.test(readFileSync(join(dir, file), 'utf8')),
    );
    expect(aliases).toEqual([]);
  });
});
