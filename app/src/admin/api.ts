// Super admin + admin API client (same login session as the officer area).
import { call, USE_MOCK } from "../officer/api";
import type { ActivityItem } from "../officer/types";

export interface Counts { received: number; pending: number; approved: number; returned: number; drafts?: number }
export interface Department extends Counts {
  id: string; name: string; district: string | null; active: boolean; created_at: string; admins: number; officers: number;
}
export interface Staff {
  id: string; display_name: string; role: "admin" | "officer"; department_id: string | null; active: boolean;
  approved?: number; returned?: number; email?: string;
}
export interface Dashboard extends Counts {
  department: string;
  by_service: ({ service: string } & Counts)[];
}
export interface Overview extends Counts { departments: number; active_departments: number; admins: number; officers: number; by_department: Department[] }
export interface NewStaff { email: string; password: string; display_name?: string }

const q = (dept?: string) => (dept ? `?department_id=${encodeURIComponent(dept)}` : "");
const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });
const patch = (body: unknown) => ({ method: "PATCH", body: JSON.stringify(body) });

// ---------- demo data (VITE_USE_MOCK=true only) ----------
const D1 = "dept-demo";
const mock = {
  depts: [
    { id: D1, name: "Demo Panchayat", district: "Karur", active: true, created_at: "2026-10-31", admins: 1, officers: 2, received: 14, pending: 5, approved: 7, returned: 2 },
    { id: "dept-2", name: "Kulithalai Municipality", district: "Karur", active: true, created_at: "2026-11-01", admins: 1, officers: 1, received: 6, pending: 3, approved: 2, returned: 1 },
  ] as Department[],
  staff: [
    { id: "s1", display_name: "head@demo.in", role: "admin", department_id: D1, active: true },
    { id: "s2", display_name: "officer1@demo.in", role: "officer", department_id: D1, active: true, approved: 5, returned: 1 },
    { id: "s3", display_name: "officer2@demo.in", role: "officer", department_id: D1, active: false, approved: 2, returned: 1 },
  ] as Staff[],
};
const wait = (ms = 200) => new Promise((r) => setTimeout(r, ms));
const sum = (ds: Department[], k: keyof Counts) => ds.reduce((n, d) => n + (d[k] ?? 0), 0);
const mockActivity = (): ActivityItem[] => {
  const at = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  return [
    { id: 4, at: at(3), action: "officer_created", who: "head@demo.in", role: "Admin", member: null, ref_no: null, service: null, target: "officer2@demo.in" },
    { id: 3, at: at(12), action: "approved", who: "officer1@demo.in", role: "Officer", member: "Lakshmi S", ref_no: "NO-2026-00112", service: "New water connection" },
    { id: 2, at: at(40), action: "admin_created", who: "me@nammaooru.in", role: "Super admin", member: null, ref_no: null, service: null, target: "head@demo.in" },
    { id: 1, at: at(45), action: "department_created", who: "me@nammaooru.in", role: "Super admin", member: null, ref_no: null, service: null, target: "Demo Panchayat" },
  ];
};

export const adminApi = {
  me: () => (USE_MOCK ? Promise.resolve({ role: "admin", department: { id: D1, name: "Demo Panchayat" } }) :
    call<{ role: string; department: { id: string; name: string } | null }>("/admin/me")),

  departments: async (): Promise<Department[]> => (USE_MOCK ? (await wait(), mock.depts) : call("/admin/departments")),
  createDepartment: async (name: string, district: string): Promise<Department> => {
    if (USE_MOCK) { const d = { id: `dept-${Date.now()}`, name, district, active: true, created_at: "now", admins: 0, officers: 0, received: 0, pending: 0, approved: 0, returned: 0 }; mock.depts.push(d); return d; }
    return call("/admin/departments", post({ name, district: district || null }));
  },
  setDepartmentActive: async (id: string, active: boolean): Promise<Department> => {
    if (USE_MOCK) { const d = mock.depts.find((x) => x.id === id)!; d.active = active; return d; }
    return call(`/admin/departments/${id}`, patch({ active }));
  },
  overview: async (): Promise<Overview> => {
    if (USE_MOCK) {
      await wait();
      const ds = mock.depts;
      return { departments: ds.length, active_departments: ds.filter((d) => d.active).length, admins: mock.staff.filter((s) => s.role === "admin").length, officers: mock.staff.filter((s) => s.role === "officer").length,
        received: sum(ds, "received"), pending: sum(ds, "pending"), approved: sum(ds, "approved"), returned: sum(ds, "returned"), by_department: ds };
    }
    return call("/admin/overview");
  },
  admins: async (dept: string): Promise<Staff[]> => (USE_MOCK ? mock.staff.filter((s) => s.role === "admin" && s.department_id === dept) : call(`/admin/departments/${dept}/admins`)),
  createAdmin: async (dept: string, body: NewStaff): Promise<Staff> => {
    if (USE_MOCK) { const s: Staff = { id: `s${Date.now()}`, display_name: body.display_name || body.email, role: "admin", department_id: dept, active: true }; mock.staff.push(s); return s; }
    return call(`/admin/departments/${dept}/admins`, post(body));
  },
  officers: async (dept?: string): Promise<Staff[]> => (USE_MOCK ? (await wait(), mock.staff.filter((s) => s.role === "officer" && s.department_id === (dept ?? D1))) : call(`/admin/officers${q(dept)}`)),
  createOfficer: async (body: NewStaff, dept?: string): Promise<Staff> => {
    if (USE_MOCK) { const s: Staff = { id: `s${Date.now()}`, display_name: body.display_name || body.email, role: "officer", department_id: dept ?? D1, active: true, approved: 0, returned: 0 }; mock.staff.push(s); return s; }
    return call(`/admin/officers${q(dept)}`, post(body));
  },
  setStaffActive: async (id: string, active: boolean): Promise<Staff> => {
    if (USE_MOCK) { const s = mock.staff.find((x) => x.id === id)!; s.active = active; return s; }
    return call(`/admin/staff/${id}`, patch({ active }));
  },
  resetMfa: async (id: string): Promise<{ reset: boolean }> => (USE_MOCK ? { reset: true } : call(`/admin/staff/${id}/reset-mfa`, post({}))),
  dashboard: async (dept?: string): Promise<Dashboard> => {
    if (USE_MOCK) {
      await wait();
      return { department: "Demo Panchayat", received: 14, pending: 5, approved: 7, returned: 2, by_service: [
        { service: "New water connection", received: 6, pending: 2, approved: 3, returned: 1 },
        { service: "Old-age pension", received: 5, pending: 2, approved: 2, returned: 1 },
        { service: "Property name transfer", received: 3, pending: 1, approved: 2, returned: 0 }] };
    }
    return call(`/admin/dashboard${q(dept)}`);
  },
  activity: async (dept?: string): Promise<ActivityItem[]> => (USE_MOCK ? (await wait(), mockActivity()) : call(`/admin/activity${q(dept)}`)),
};
