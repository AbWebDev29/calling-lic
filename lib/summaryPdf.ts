import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { NopSummary } from "@/lib/nop";

// The built-in PDF fonts only have Latin letters. Anything else would print as random symbols.
const latin = (text: string) => text.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
const count = (value: number) => value.toLocaleString("en-IN");

/** Builds the summary report and downloads it. */
export function downloadSummaryPdf(summary: NopSummary, fileLabel: string) {
  const doc = new jsPDF();
  const now = new Date();
  const left = 14;

  doc.setFontSize(16).setFont("helvetica", "bold").text("Call summary report", left, 18);
  doc.setFontSize(10).setFont("helvetica", "normal").setTextColor(90);
  const intro = doc.splitTextToSize([
    `File: ${latin(fileLabel)}`,
    `Created: ${latin(now.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }))}`,
    `Agents called: ${count(summary.agents)}   Total NOP: ${count(summary.nop)}`,
    "Covers all dates. Each agent counts once, with the NOP from their latest call that has one.",
  ].join("\n"), 180) as string[];
  doc.text(intro, left, 26);

  const table = (title: string, startY: number, head: string[], body: string[][], foot: string[]) => {
    // Keeps a heading off the bottom of a page, away from its table.
    if (startY > doc.internal.pageSize.getHeight() - 45) { doc.addPage(); startY = 18; }
    doc.setFontSize(12).setFont("helvetica", "bold").setTextColor(15).text(title, left, startY);
    const numbers = { halign: "right" } as const;
    autoTable(doc, {
      startY: startY + 3,
      margin: { left, right: left },
      head: [head],
      body,
      foot: [foot],
      showFoot: "lastPage",
      styles: { fontSize: 9 },
      headStyles: { fillColor: [15, 23, 42] },
      footStyles: { fillColor: [241, 245, 249], textColor: 15 },
      columnStyles: { [head.length - 2]: numbers, [head.length - 1]: numbers },
      didParseCell: ({ section, column, cell }) => {
        if (section !== "body" && column.index >= head.length - 2) cell.styles.halign = "right";
      },
    });
    return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  };

  const end = table(
    "By submanager and leader code",
    26 + intro.length * 5 + 5,
    ["Called by", "Leader code", "Agents called", "NOP"],
    summary.byCaller.map(row => [latin(row.caller), latin(row.leaderCode), count(row.agents), count(row.nop)]),
    ["Total", "", "", count(summary.nop)],
  );
  table(
    "Total by leader code",
    end + 12,
    ["Leader code", "Agents called", "NOP"],
    summary.byLeader.map(row => [latin(row.leaderCode), count(row.agents), count(row.nop)]),
    ["Total", count(summary.agents), count(summary.nop)],
  );

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page).setFontSize(8).setFont("helvetica", "normal").setTextColor(120)
      .text(`Page ${page} of ${pages}`, doc.internal.pageSize.getWidth() - left, doc.internal.pageSize.getHeight() - 8, { align: "right" });
  }

  const date = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  doc.save(`call_summary_${fileLabel.replace(/[^a-z0-9-_]+/gi, "_")}_${date}.pdf`);
}
