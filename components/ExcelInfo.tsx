"use client";

import { FileSpreadsheet } from "lucide-react";

const COLUMNS = ["agentCode", "name", "mobile", "submanagerName", "leaderCode", "data1", "data2", "data3", "data4"];

export default function ExcelInfo() {
  const downloadTemplate = async () => {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([
      COLUMNS,
      ["AGT001", "John Doe", "1234567890", "Anvi", "LDR123", "A", "B", "C", "D"],
      ["AGT002", "Jane Smith", "0987654321", "Anvi", "LDR456", "E", "F", "G", "H"],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Leads Template");
    XLSX.writeFile(wb, "lead_template.xlsx");
  };

  return (
    <details className="excel-info" data-ui="L8">
      <summary><FileSpreadsheet size={18} aria-hidden="true" /> Excel columns and template</summary>
      <p>Use these columns, in this order:</p>
      <p className="excel-columns">{COLUMNS.map(column => <code key={column}>{column}</code>)}</p>
      <button type="button" className="button" onClick={downloadTemplate}>Download template</button>
    </details>
  );
}
