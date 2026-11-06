import { type HeatmapCell, parseDateString } from "@spine/core";

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * Returns weekday rail labels for the 7-row heatmap grid.
 * Row 0 corresponds to the weekday of cells[0][0].date.
 * Only Mon/Wed/Fri (indices 0, 2, 4 in Mon=0..Sun=6 convention) get letters; others are empty.
 */
export function weekdayRailLabels(cells: HeatmapCell[][]): string[] {
  const firstCol = cells[0];
  if (!firstCol || firstCol.length === 0) {
    return ["", "", "", "", "", "", ""];
  }
  // cells[col][row] - first cell of first column determines the weekday of row 0
  const firstDate = firstCol[0]!.date;
  if (!firstDate) {
    return ["", "", "", "", "", "", ""];
  }
  // parseDateString returns Date at local noon; getDay() is 0=Sun..6=Sat
  const firstDow = parseDateString(firstDate).getDay(); // 0=Sun..6=Sat
  // Convert to Mon=0..Sun=6 for our labeling convention (Mon/Wed/Fri at 0,2,4)
  const firstDowMon0 = (firstDow + 6) % 7;

  const labels: string[] = [];
  for (let row = 0; row < 7; row += 1) {
    const dow = (firstDowMon0 + row) % 7; // 0=Mon..6=Sun
    // Label only Mon(0), Wed(2), Fri(4)
    if (dow === 0 || dow === 2 || dow === 4) {
      labels.push(WEEKDAY_LETTERS[dow + 1]!); // +1 because WEEKDAY_LETTERS is Sun=0
    } else {
      labels.push("");
    }
  }
  return labels;
}
