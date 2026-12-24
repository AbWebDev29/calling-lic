const MAX_FILE_MB = 5;
const MAX_ROWS = 10_000;

export function checkExcelFile(file: File) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`This file is larger than ${MAX_FILE_MB} MB. Split it into smaller files.`);
}

export function checkExcelRows(count: number) {
  if (count > MAX_ROWS) throw new Error(`This file has ${count.toLocaleString("en-IN")} rows. The limit is ${MAX_ROWS.toLocaleString("en-IN")} per upload.`);
}
