export interface Lead {
  id: number;
  agent_code: string | null;
  name: string;
  mobile: string | null;
  submanager_name?: string | null;
  submanager_id?: string | null;
  manager_id?: string;
  file_id?: string | null;
  leader_code?: string | null;
  data1?: string | null;
  data2?: string | null;
  data3?: string | null;
  data4?: string | null;
  status: string;
  source: string;
}

export interface CallLog {
  id: number;
  lead_id: number;
  lead_name: string;
  company: string;
  phone: string;
  disposition: string;
  notes?: string | null;
  called_at: string;
  manager_id?: string;
  user_id?: string;
  file_id?: string | null;
}

export interface MasterFile {
  id: string;
  manager_id: string;
  file_name: string;
  row_count: number;
  uploaded_at: string;
}

export interface Person {
  id: string;
  name: string;
  email: string;
}

export type Role = "manager" | "submanager";
