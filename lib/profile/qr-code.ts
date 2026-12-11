import qrcode from "qrcode-generator";

export type QrMatrix = {
  moduleCount: number;
  isDark: (row: number, col: number) => boolean;
};

export type QrSvg = {
  viewBoxSize: number;
  path: string;
};

// The library default encodes one byte per UTF-16 code unit and would corrupt
// non-ASCII content; encode the UTF-8 bytes instead.
qrcode.stringToBytes = (value: string) => Array.from(new TextEncoder().encode(value));

export function buildQrMatrix(content: string): QrMatrix {
  const qr = qrcode(0, "M");
  qr.addData(content, "Byte");
  qr.make();
  return { moduleCount: qr.getModuleCount(), isDark: (row, col) => qr.isDark(row, col) };
}

export function qrSvgPath(matrix: QrMatrix): string {
  let path = "";
  for (let row = 0; row < matrix.moduleCount; row += 1) {
    let col = 0;
    while (col < matrix.moduleCount) {
      if (!matrix.isDark(row, col)) {
        col += 1;
        continue;
      }
      let run = 1;
      while (col + run < matrix.moduleCount && matrix.isDark(row, col + run)) {
        run += 1;
      }
      path += `M${col} ${row}h${run}v1h-${run}z`;
      col += run;
    }
  }
  return path;
}

export function buildQrSvg(content: string): QrSvg {
  const matrix = buildQrMatrix(content);
  return { viewBoxSize: matrix.moduleCount + 8, path: qrSvgPath(matrix) };
}
