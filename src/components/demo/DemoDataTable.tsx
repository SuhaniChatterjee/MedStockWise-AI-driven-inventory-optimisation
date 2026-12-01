import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

// Rows can come from two different sources with slightly different shapes
// (DB-fetched prediction_history rows vs. CSVUploadWizard's live results),
// so every field is optional here rather than asserting one canonical shape.
export interface DemoResultRow {
  predicted_demand?: number | null;
  inventory_items?: { item_name?: string; item_type?: string } | null;
  feature_values?: {
    shortfall?: number | string;
    replenishment_needs?: number | string;
    shortage_risk?: boolean | null;
    [key: string]: unknown;
  } | null;
}

interface DemoDataTableProps {
  data: DemoResultRow[];
}

export function DemoDataTable({ data }: DemoDataTableProps) {
  if (!data || data.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No sample data available
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item Name</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">Predicted Demand</TableHead>
            <TableHead className="text-right">Shortfall</TableHead>
            <TableHead className="text-right">Restock Needed</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((item, idx) => {
            const shortfall = Number(item.feature_values?.shortfall ?? 0) || 0;
            const restock = Number(item.feature_values?.replenishment_needs ?? 0) || 0;
            const atRisk = item.feature_values?.shortage_risk === true || restock > 0;
            return (
            <TableRow key={idx}>
              <TableCell className="font-medium">
                {item.inventory_items?.item_name || "Unknown"}
              </TableCell>
              <TableCell>{item.inventory_items?.item_type || "N/A"}</TableCell>
              <TableCell className="text-right">
                {item.predicted_demand?.toFixed(0) || "N/A"}
              </TableCell>
              <TableCell className="text-right">
                <span className={shortfall > 0 ? "text-destructive font-semibold" : ""}>
                  {shortfall.toFixed(0)}
                </span>
              </TableCell>
              <TableCell className="text-right">
                {restock.toFixed(0)}
              </TableCell>
              <TableCell>
                {shortfall > 0 ? (
                  <Badge variant="destructive">Below Minimum</Badge>
                ) : atRisk ? (
                  <Badge className="bg-warning text-warning-foreground">Reorder Soon</Badge>
                ) : (
                  <Badge variant="outline">Adequate</Badge>
                )}
              </TableCell>
            </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
