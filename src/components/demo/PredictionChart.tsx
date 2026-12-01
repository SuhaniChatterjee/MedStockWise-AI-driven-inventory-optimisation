import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { DemoResultRow } from "./DemoDataTable";

interface PredictionChartProps {
  data: DemoResultRow[];
}

export function PredictionChart({ data }: PredictionChartProps) {
  // Forecast demand over the restock lead time vs stock on hand, per item.
  // Items are separate categories, so bars (not a line) are the honest form.
  // Only real values are plotted -- an earlier version invented an "actual
  // usage" series (predicted * 0.9) when no observation existed.
  const chartData = data.slice(0, 10).map((item, idx) => {
    const stock = Number(item.feature_values?.current_stock);
    return {
      name: item.inventory_items?.item_name?.replace(/\s*\(.*\)$/, "").substring(0, 18) || `Item ${idx + 1}`,
      predicted: Math.round(item.predicted_demand || 0),
      stock: Number.isFinite(stock) ? stock : null,
    };
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Forecast Demand vs Stock on Hand</CardTitle>
        <CardDescription>
          Demand expected over each item's restock lead time, against what is in stock now. Where the
          forecast bar approaches the stock bar, the item needs reordering.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={chartData} barGap={2}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" angle={-35} textAnchor="end" height={90} interval={0} fontSize={12} />
            <YAxis fontSize={12} />
            <Tooltip />
            <Legend verticalAlign="top" height={32} />
            <Bar dataKey="predicted" name="Forecast demand (lead time)" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            <Bar dataKey="stock" name="Stock on hand" fill="hsl(var(--warning))" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
