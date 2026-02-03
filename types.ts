
export interface TimeEntry {
  date: string;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3?: string;
  s3?: string;
  obs?: string;
}

export interface ExtractionResult {
  entries: TimeEntry[];
  summary: {
    employeeName?: string;
    period?: string;
  };
}
