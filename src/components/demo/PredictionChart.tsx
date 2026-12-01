import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { DemoResultRow } from "./DemoDataTable";

interface PredictionChartProps {
  data: DemoResultRow[];
}

export function PredictionChart({ data }: PredictionChartProps) {
  // Forecast demand over the restock lead time vs stock on hand. (This used
  // to plot an "actual usage" line that fell back to predicted * 0.9 when no
  // real observation existed -- a fabricated series. Only real values now.)
  const chartData = data.slice(0, 10).map((item, idx) => {
    const stock = Number(item.feature_values?.current_stock);
    return {
      name: item.inventory_items?.item_name?.substring(0, 15) || `Item ${idx + 1}`,
      predicted: item.predicted_demand || 0,
      stock: Number.isFinite(stock) ? stock : null,
    };
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Forecast Demand vs Stock on Hand</CardTitle>
        <CardDescription>
          Demand expected over each item's restock lead time, against what is in stock now
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
            <YAxis />
            <Tooltip />
            <Legend />
            <Line
              type="monotone"
              dataKey="predicted"
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              name="Forecast Demand (lead time)"
            />
            <Line
              type="monotone"
              dataKey="stock"
              stroke="hsl(var(--warning))"
              strokeWidth={2}
              name="Stock on Hand"
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
