// @ts-ignore
import XLSX from "xlsx";
import path from "path";

const filePath = path.resolve("/home/runner/workspace/attached_assets/AI_XP_Agenda_1774532965093.xlsx");
// @ts-ignore
const wb = XLSX.readFile(filePath);

// @ts-ignore
console.log("Sheets:", wb.SheetNames);

// @ts-ignore
for (const sheetName of wb.SheetNames) {
  console.log(`\n=== Sheet: ${sheetName} ===`);
  // @ts-ignore
  const ws = wb.Sheets[sheetName];
  // @ts-ignore
  const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  for (const row of data as unknown[][]) {
    if ((row as string[]).some(cell => cell !== "")) {
      console.log(JSON.stringify(row));
    }
  }
}
