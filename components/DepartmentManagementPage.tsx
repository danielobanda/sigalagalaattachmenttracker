"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Pencil, Plus, RefreshCw, Save, Trash2, X } from "lucide-react";

type Department = { id: string; name: string; code: string | null; staffCount: number; studentCount: number; created_at: string };
export function DepartmentManagementPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCode, setEditCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/admin/departments", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load departments.");
      setDepartments(data.departments || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load departments."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function createDepartment(e: FormEvent) {
    e.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/departments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, code }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Department could not be created.");
      setName(""); setCode(""); setNotice("Department added."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Department could not be created."); }
    finally { setSaving(false); }
  }

  function beginEdit(department: Department) {
    setEditing(department.id); setEditName(department.name); setEditCode(department.code || ""); setError(""); setNotice("");
  }
  async function saveEdit(e: FormEvent) {
    e.preventDefault(); if (!editing) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/departments", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editing, name: editName, code: editCode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Department could not be updated.");
      setEditing(null); setNotice("Department updated."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Department could not be updated."); }
    finally { setSaving(false); }
  }
  async function removeDepartment(department: Department) {
    if (!window.confirm(`Delete “${department.name}”? This is only allowed when no staff or students are assigned to it.`)) return;
    setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/departments?id=" + encodeURIComponent(department.id), { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Department could not be deleted.");
      setNotice("Department deleted."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Department could not be deleted."); }
  }

  return <main className="userAdminPage">
    <header className="userAdminHeader"><Link href="/users"><ArrowLeft size={16}/> Back to User Management</Link><span><Building2 size={17}/> ADMINISTRATION</span></header>
    <div className="userAdminContent departmentContent">
      <div className="userAdminTitle"><div><h1>Department Management</h1><p>Maintain the official academic departments used for staff and student records.</p></div><button className="userRefresh" onClick={() => void load()}><RefreshCw size={14}/> Refresh</button></div>
      {error && <div className="userAlert error">{error}</div>}{notice && <div className="userAlert success">{notice}</div>}
      <section className="userAdminPanel">
        <div className="userPanelTitle"><Plus size={18}/><div><b>Add a department</b><small>Use the institution's official department name. Codes are optional internal labels.</small></div></div>
        <form className="departmentForm" onSubmit={createDepartment}>
          <label>Department name<input required minLength={2} maxLength={160} value={name} onChange={e => setName(e.target.value)} placeholder="Enter official department name"/></label>
          <label>Internal code <span>(optional)</span><input maxLength={24} value={code} onChange={e => setCode(e.target.value)} placeholder="Optional — not an official code"/></label>
          <button className="userSubmit" disabled={saving}><Plus size={15}/>{saving ? "Saving…" : "Add Department"}</button>
        </form>
      </section>
      <section className="userAdminPanel">
        <div className="userPanelTitle"><Building2 size={18}/><div><b>Academic departments</b><small>{departments.length} departments registered</small></div></div>
        {loading ? <p className="userMuted">Loading departments…</p> : <div className="userTableWrap">
          <table className="userTable departmentTable"><thead><tr><th>Department</th><th>Internal code</th><th>Staff</th><th>Students</th><th>Actions</th></tr></thead>
            <tbody>{departments.map(department => <tr key={department.id}>
              <td><b>{department.name}</b></td><td>{department.code || "—"}</td><td>{department.staffCount}</td><td>{department.studentCount}</td>
              <td><div className="departmentActions"><button className="userToggle" onClick={() => beginEdit(department)}><Pencil size={12}/> Edit</button><button className="userToggle departmentDelete" onClick={() => void removeDepartment(department)}><Trash2 size={12}/> Delete</button></div></td>
            </tr>)}</tbody>
          </table>
          {departments.length === 0 && <p className="userMuted">No departments have been registered.</p>}
        </div>}
      </section>
      {editing && <div className="departmentModalShade"><section className="departmentModal"><div className="departmentModalHead"><b>Edit department</b><button onClick={() => setEditing(null)} aria-label="Close"><X size={18}/></button></div>
        <form className="departmentForm" onSubmit={saveEdit}>
          <label>Department name<input required minLength={2} maxLength={160} value={editName} onChange={e => setEditName(e.target.value)}/></label>
          <label>Internal code <span>(optional)</span><input maxLength={24} value={editCode} onChange={e => setEditCode(e.target.value)} placeholder="Optional internal label"/></label>
          <div className="departmentModalActions"><button type="button" className="userRefresh" onClick={() => setEditing(null)}>Cancel</button><button className="userSubmit" disabled={saving}><Save size={14}/>{saving ? "Saving…" : "Save changes"}</button></div>
        </form>
      </section></div>}
      <p className="userAdminFoot">© 2026 Obanda Global Tech Solutions. All rights reserved.</p>
    </div>
  </main>;
}
