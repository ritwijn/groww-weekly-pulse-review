import Papa from "papaparse";

/**
 * Cells starting with these characters are executed as formulas by spreadsheet apps.
 * Prefixing them with a quote keeps review text inert when a CSV is opened in Excel/Sheets.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function neutralizeFormula(value: string): string {
  return FORMULA_START.test(value) ? `'${value}` : value;
}

export function toCsv<T extends Record<string, unknown>>(rows: T[], columns: (keyof T & string)[]): string {
  const data = rows.map((row) =>
    columns.map((col) => {
      const value = row[col];
      if (value === null || value === undefined) return "";
      if (value instanceof Date) return value.toISOString();
      return typeof value === "string" ? neutralizeFormula(value) : String(value);
    }),
  );
  const csv = Papa.unparse({ fields: columns, data }, { newline: "\r\n" });
  // Always end with exactly one line break (Papa adds one only when there are no data rows).
  return csv.endsWith("\r\n") ? csv : `${csv}\r\n`;
}

export function parseCsv<T>(text: string): T[] {
  const result = Papa.parse<T>(text, { header: true, skipEmptyLines: true });
  if (result.errors.length > 0) {
    const first = result.errors[0];
    throw new Error(`CSV parse error on row ${first.row ?? "?"}: ${first.message}`);
  }
  return result.data;
}
