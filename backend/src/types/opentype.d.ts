// opentype.js 2.x ships no type declarations; only the small part used for measuring text is described.
declare module 'opentype.js' {
  export interface Font {
    unitsPerEm: number;
    getAdvanceWidth(text: string, fontSize?: number, options?: { kerning?: boolean }): number;
  }
  export function parse(buffer: ArrayBuffer): Font;
}
