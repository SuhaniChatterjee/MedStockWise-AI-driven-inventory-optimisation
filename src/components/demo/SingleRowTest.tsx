import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Play, Copy, Sparkles } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";

interface SingleRowPredictionResult {
  estimated_demand: number;
  inventory_shortfall: number;
  replenishment_needs: number;
  seasonal_multiplier?: number;
  demand_category?: string;
  region?: string;
  confidence?: number;
  shortage_risk?: boolean | null;
  model_source?: "ml_service" | "fallback_formula";
  model_version?: string;
}

const DEMAND_CATEGORIES: { value: string; label: string }[] = [
  { value: "general", label: "General (no seasonality)" },
  { value: "respiratory_airway", label: "Respiratory / airway" },
  { value: "allergy", label: "Allergy" },
  { value: "analgesic", label: "Analgesic" },
  { value: "anti_inflammatory", label: "Anti-inflammatory" },
  { value: "sedative", label: "Sedative" },
];

export function SingleRowTest() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SingleRowPredictionResult | null>(null);
  const [formData, setFormData] = useState({
    item_name: "Salbutamol Inhalers",
    item_type: "Consumable",
    current_stock: "450",
    min_required: "200",
    max_capacity: "1000",
    avg_usage_per_day: "55",
    restock_lead_time: "7",
    unit_cost: "2.50",
    vendor_name: "MedSupply Inc",
    demand_category: "respiratory_airway",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke("run-predictions", {
        body: {
          run_all: false,
          single_prediction: {
            ...formData,
            current_stock: parseInt(formData.current_stock),
            min_required: parseInt(formData.min_required),
            max_capacity: parseInt(formData.max_capacity),
            avg_usage_per_day: parseFloat(formData.avg_usage_per_day),
            restock_lead_time: parseInt(formData.restock_lead_time),
            unit_cost: parseFloat(formData.unit_cost)
          }
        }
      });

      if (error) throw error;

      setResult(data);
      toast({
        title: "Prediction Complete",
        description: "Single row prediction processed successfully",
      });
    } catch (error) {
      toast({
        title: "Prediction Failed",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const copyAPIRequest = () => {
    const apiRequest = {
      endpoint: "/functions/v1/run-predictions",
      method: "POST",
      body: {
        run_all: false,
        single_prediction: formData
      }
    };
    
    navigator.clipboard.writeText(JSON.stringify(apiRequest, null, 2));
    toast({
      title: "Copied to Clipboard",
      description: "API request payload copied",
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Try One Item
          </CardTitle>
          <CardDescription>
            Test the model with a single inventory item (fields auto-populated with example values)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="item_name">Item Name</Label>
                <Input
                  id="item_name"
                  value={formData.item_name}
                  onChange={(e) => setFormData({...formData, item_name: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="item_type">Item Type</Label>
                <Select 
                  value={formData.item_type}
                  onValueChange={(value) => setFormData({...formData, item_type: value})}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Equipment">Equipment</SelectItem>
                    <SelectItem value="Consumable">Consumable</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="demand_category">Demand Pattern</Label>
                <Select
                  value={formData.demand_category}
                  onValueChange={(value) => setFormData({ ...formData, demand_category: value })}
                >
                  <SelectTrigger id="demand_category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DEMAND_CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="current_stock">Current Stock</Label>
                <Input
                  id="current_stock"
                  type="number"
                  value={formData.current_stock}
                  onChange={(e) => setFormData({...formData, current_stock: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="min_required">Min Required</Label>
                <Input
                  id="min_required"
                  type="number"
                  value={formData.min_required}
                  onChange={(e) => setFormData({...formData, min_required: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="max_capacity">Max Capacity</Label>
                <Input
                  id="max_capacity"
                  type="number"
                  value={formData.max_capacity}
                  onChange={(e) => setFormData({...formData, max_capacity: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="avg_usage_per_day">Avg Usage/Day</Label>
                <Input
                  id="avg_usage_per_day"
                  type="number"
                  value={formData.avg_usage_per_day}
                  onChange={(e) => setFormData({...formData, avg_usage_per_day: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="restock_lead_time">Lead Time (days)</Label>
                <Input
                  id="restock_lead_time"
                  type="number"
                  value={formData.restock_lead_time}
                  onChange={(e) => setFormData({...formData, restock_lead_time: e.target.value})}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="unit_cost">Unit Cost ($)</Label>
                <Input
                  id="unit_cost"
                  type="number"
                  step="0.01"
                  value={formData.unit_cost}
                  onChange={(e) => setFormData({...formData, unit_cost: e.target.value})}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="vendor_name">Vendor Name</Label>
              <Input
                id="vendor_name"
                value={formData.vendor_name}
                onChange={(e) => setFormData({...formData, vendor_name: e.target.value})}
              />
            </div>

            <div className="flex gap-2">
              <Button type="submit" disabled={loading} className="flex-1 gap-2">
                <Play className="h-4 w-4" />
                {loading ? "Processing..." : "Run Prediction"}
              </Button>
              <Button type="button" variant="outline" onClick={copyAPIRequest}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>Prediction Result</CardTitle>
            <CardDescription>Model output with explainability</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="p-4 border rounded-lg">
                <p className="text-sm text-muted-foreground">Estimated Demand</p>
                <p className="text-2xl font-bold text-primary">{result.estimated_demand?.toFixed(0)}</p>
              </div>
              <div className="p-4 border rounded-lg">
                <p className="text-sm text-muted-foreground">Inventory Shortfall</p>
                <p className="text-2xl font-bold text-destructive">{result.inventory_shortfall?.toFixed(0)}</p>
              </div>
              <div className="p-4 border rounded-lg col-span-2">
                <p className="text-sm text-muted-foreground">Replenishment Needs</p>
                <p className="text-2xl font-bold text-warning">{result.replenishment_needs?.toFixed(0)}</p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4" />
                How this forecast was built
              </h4>
              {(() => {
                const usage = parseFloat(formData.avg_usage_per_day) || 0;
                const lead = parseInt(formData.restock_lead_time) || 0;
                const mult = result.seasonal_multiplier ?? 1;
                const rows: [string, string][] = [
                  ["Baseline usage / day", usage.toFixed(1)],
                  [
                    `Seasonal multiplier (${result.demand_category ?? formData.demand_category}, ${result.region ?? "temperate"}, today)`,
                    `x ${mult.toFixed(3)}`,
                  ],
                  ["Restock lead time", `x ${lead} days`],
                  ["Forecast demand over lead time", `= ${result.estimated_demand?.toFixed(0)}`],
                ];
                return (
                  <div className="rounded-lg border divide-y text-sm">
                    {rows.map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between px-3 py-2">
                        <span className="text-muted-foreground">{label}</span>
                        <span className="font-mono font-medium">{value}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
              <div className="flex flex-wrap gap-2">
                <Badge variant={result.shortage_risk ? "destructive" : "outline"}>
                  {result.shortage_risk ? "Shortage risk before restock arrives" : "No shortage risk"}
                </Badge>
                <Badge variant="outline">
                  {result.model_source === "ml_service"
                    ? `Global model ${result.model_version ?? ""}`.trim()
                    : "Fallback formula (model service unavailable)"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                The global LightGBM model's seasonal curves set the multiplier for this demand pattern and
                climate; the item's own usage sets the scale, so the same model serves any hospital.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
