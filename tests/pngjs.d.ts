// Minimal ambient types for the untyped `pngjs` package (test-only use:
// extensions suite renders a tiny bitmap PNG for the OCR pipeline check).
declare module 'pngjs' {
  export class PNG {
    constructor(opts: { width: number; height: number });
    width: number;
    height: number;
    data: Buffer;
    static sync: {
      write(png: PNG): Buffer;
      read(buf: Buffer): PNG;
    };
  }
}
