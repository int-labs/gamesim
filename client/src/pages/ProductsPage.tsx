import { useEffect, useState } from "react";
import { Alert, Button, Card, Checkbox, DataTable, Heading, Input, PageHeader, Select, TextField, type DataTableColumn } from "@stratagem/design-system";
import { getProducts, createProduct, deleteProduct, getSimulationTypes, getSegments } from "../api";
import type { Product } from "../types";

const BLANK = {
  simulationTypeId: "",
  segmentId: "",
  productName: "",
  productType: "",
  description: "",
};

export default function ProductsPage() {
  
  const [baseVariablesJson, setBaseVariablesJson] = useState("{}");
  const [useChargeoffRate, setUseChargeoffRate] = useState(false);
  const [chargeoffRate, setChargeoffRate] = useState(0);
  const [rows, setRows] = useState<Product[]>([]);
  const [form, setForm] = useState({ ...BLANK });
  const [filterSimType, setFilterSimType] = useState("");
  const [filterSegment, setFilterSegment] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [baseVariables, setBaseVariables] = useState<Record<string, number>>({});
  const [bvForm, setBvForm] = useState({ key: "", value: 0 });
  const [editingBvKey, setEditingBvKey] = useState<string | null>(null);

  const resetBvForm = () => {
    setBvForm({ key: "", value: 0 });
    setEditingBvKey(null);
  };

  const handleAdd = () => {
    if (!bvForm.key) return;
    setBaseVariables(bv => ({ ...bv, [bvForm.key]: bvForm.value }));
    resetBvForm();
  };

  const handleEdit = (key: string) => {
    setEditingBvKey(key);
    setBvForm({ key, value: baseVariables[key] });
  };

  const handleRemove = (key: string) => {
    setBaseVariables(bv => {
      const next = { ...bv };
      delete next[key];
      return next;
    });
    if (editingBvKey === key) resetBvForm();
  };

  const load = async () => {
    try {
      const res = await getProducts(filterSimType || undefined, filterSegment || undefined);
      setRows(res.data?.data ?? res.data);
    } catch (e: any) {
      setError(e.message);
    }
  };

  useEffect(() => { load(); }, [filterSimType, filterSegment]);

  const [simulationTypes, setSimulationTypes] = useState<any[]>([]);
  useEffect(() => {
    getSimulationTypes()
      .then((res) => setSimulationTypes(res.data?.data ?? res.data))
      .catch((e: any) => setError(e.message));
  }, []);
  const typeOptions = simulationTypes.map((st: any) => ({ value: st._id, label: st.name || "(unnamed type)" }));

  // Segments of the chosen type only, one list for the filter and one for the create form.
  const [filterSegments, setFilterSegments] = useState<any[]>([]);
  const [formSegments, setFormSegments] = useState<any[]>([]);
  useEffect(() => {
    if (!filterSimType) { setFilterSegments([]); return; }
    getSegments(filterSimType)
      .then((res) => setFilterSegments(res.data?.data ?? res.data ?? []))
      .catch((e: any) => setError(e.message));
  }, [filterSimType]);
  useEffect(() => {
    if (!form.simulationTypeId) { setFormSegments([]); return; }
    getSegments(form.simulationTypeId)
      .then((res) => setFormSegments(res.data?.data ?? res.data ?? []))
      .catch((e: any) => setError(e.message));
  }, [form.simulationTypeId]);
  const segmentOptions = (list: any[]) => list.map((s: any) => ({ value: s._id, label: s.name || "(unnamed segment)" }));

  const handleCreate = async () => {
    setLoading(true);
    setError("");
    try {
      await createProduct({
        ...form,
        active: true,
        baseVariables: {
          ...baseVariables,
          ...(useChargeoffRate ? { chargeoffRate } : {}),
        },
      });
      setForm({ ...BLANK });
      setBaseVariables({});
      resetBvForm();
      setUseChargeoffRate(false);
      setChargeoffRate(0);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this product?")) return;
    try {
      await deleteProduct(id);
      await load();
    } catch (e: any) {
      setError(e.response?.data?.message ?? e.message);
    }
  };

  return (
    <>
      <PageHeader title="Products" />
      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap items-end gap-4">
        {/* Changing the type clears the segment: one from the previous type stays selectable otherwise */}
        <Select label="Filter by Simulation Type" placeholder="-- none --" value={filterSimType || null} onValueChange={(v) => { setFilterSimType(v ?? ""); setFilterSegment(""); }} options={typeOptions} />
        <Select label="Filter by Segment" placeholder="-- none --" value={filterSegment || null} onValueChange={(v) => setFilterSegment(v ?? "")} disabled={!filterSimType} options={segmentOptions(filterSegments)} />
      </div>

      <Card>
        <Heading level={3}>Create</Heading>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Simulation Type" placeholder="-- select --" value={form.simulationTypeId || null} onValueChange={(v) => setForm(f => ({ ...f, simulationTypeId: v ?? "", segmentId: "" }))} options={typeOptions} />
          <Select label="Segment" placeholder="-- select --" value={form.segmentId || null} onValueChange={(v) => setForm(f => ({ ...f, segmentId: v ?? "" }))} disabled={!form.simulationTypeId} options={segmentOptions(formSegments)} />
          <TextField label="Product Name" value={form.productName} onChange={e => setForm(f => ({ ...f, productName: e.target.value }))} />
          <TextField label="Product Type" value={form.productType} onChange={e => setForm(f => ({ ...f, productType: e.target.value }))} />
          <TextField label="Description" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
        </div>

        <Card variant="panel">
          <Heading level={4}>Base Variables</Heading>
          <DataTable
            label="Base Variables"
            density="compact"
            columns={BV_COLUMNS}
            rows={Object.entries(baseVariables)}
            rowKey={([key]) => key}
            rowActions={([key]) => (
              <>
                <Button variant="text" onClick={() => handleEdit(key)}>Edit</Button>
                <Button variant="text" tone="danger" onClick={() => handleRemove(key)}>Delete</Button>
              </>
            )}
          />
          <div className="flex flex-wrap items-end gap-2">
            <Input
              aria-label="key"
              placeholder="key"
              value={bvForm.key}
              onChange={e => setBvForm(f => ({ ...f, key: e.target.value }))}
              disabled={!!editingBvKey}
            />
            <Input
              aria-label="value"
              type="number"
              placeholder="value"
              value={bvForm.value}
              onChange={e => setBvForm(f => ({ ...f, value: Number(e.target.value) }))}
            />
            <Button variant="outline" onClick={handleAdd}>{editingBvKey ? "Update" : "Add"} Variable</Button>
            {editingBvKey && <Button variant="text" onClick={resetBvForm}>Cancel</Button>}
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 type-label">
            <Checkbox checked={useChargeoffRate} onCheckedChange={checked => setUseChargeoffRate(checked)} />
            Use Chargeoff Rate
          </label>
          {useChargeoffRate && (
            <TextField label="Rate" type="number" value={chargeoffRate} onChange={e => setChargeoffRate(Number(e.target.value))} />
          )}
        </div>

        <Button className="self-start" onClick={handleCreate} disabled={loading}>Create</Button>
      </Card>

      <Card>
        <Heading level={3}>All Products</Heading>
        <DataTable
          label="All Products"
          columns={COLUMNS}
          rows={rows}
          rowKey={r => r._id}
          rowActions={r => <Button variant="text" tone="danger" onClick={() => handleDelete(r._id)}>Delete</Button>}
        />
      </Card>
    </>
  );
}

const BV_COLUMNS: DataTableColumn<[string, number]>[] = [
  { id: "key", header: "key", cell: ([key]) => key, primary: true },
  { id: "value", header: "value", cell: ([, value]) => value },
];

const COLUMNS: DataTableColumn<Product>[] = [
  { id: "_id", header: "_id", cell: r => r._id },
  { id: "simulationTypeId", header: "SimTypeId", cell: r => r.simulationTypeId },
  { id: "segmentId", header: "SegmentId", cell: r => r.segmentId },
  { id: "productName", header: "Name", cell: r => r.productName, primary: true },
  { id: "productType", header: "Type", cell: r => r.productType },
  { id: "active", header: "Active", cell: r => (r.active ? "✓" : "✗") },
  { id: "order", header: "Order", cell: r => r.order },
];
