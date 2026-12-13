import { readFile } from 'node:fs/promises';
import { GlobalFonts, createCanvas } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { registerFonts } from '../src/fonts.ts';

const file = (path: string) => readFile(new URL(path, import.meta.url));

describe('the shipped font', () => {
  it('is the same Inter the web app draws its videos with', async () => {
    const cli = await file('../fonts/InterVariable.woff2');
    const web = await file('../../web/public/fonts/InterVariable.woff2');
    expect(cli.equals(web)).toBe(true);
  });

  it('draws text in every weight the videos use', () => {
    registerFonts();
    expect(GlobalFonts.has('Inter')).toBe(true);
    const ctx = createCanvas(10, 10).getContext('2d');
    const widths = [300, 400, 600, 700].map((weight) => {
      ctx.font = `${weight} 40px "Inter"`;
      return ctx.measureText('34.8 km').width;
    });
    expect(widths.every((width) => width > 0)).toBe(true);
    expect(new Set(widths).size).toBe(widths.length);
  });
});
