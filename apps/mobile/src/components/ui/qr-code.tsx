import QRCode from "qrcode";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { BW } from "../../theme/bw";

interface QrMatrixRow {
  id: string;
  cells: { id: string; dark: boolean }[];
}

export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
  const { rows, cellSize } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const computedCell = Math.floor(size / count);

    const matrix: QrMatrixRow[] = [];
    for (let r = 0; r < count; r++) {
      const cells: { id: string; dark: boolean }[] = [];
      for (let c = 0; c < count; c++) {
        cells.push({
          id: `c-${r}-${c}`,
          dark: Boolean(data[r * count + c]),
        });
      }
      matrix.push({ id: `r-${r}`, cells });
    }
    return { rows: matrix, cellSize: computedCell };
  }, [value, size]);

  return (
    <View style={styles.frame}>
      <View style={styles.matrix}>
        {rows.map((row) => (
          <View key={row.id} style={styles.row}>
            {row.cells.map((cell) => (
              <View
                key={cell.id}
                style={{
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: cell.dark ? BW.fg : BW.surface,
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    padding: 14,
    backgroundColor: BW.surface,
    borderWidth: 1,
    borderColor: BW.border,
    borderRadius: 14,
  },
  matrix: {
    backgroundColor: BW.surface,
  },
  row: {
    flexDirection: "row",
  },
});
