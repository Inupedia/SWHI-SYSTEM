export interface StandardFormFieldDefinition {
  id: string;
  label: string;
  valueType: string;
  required: string;
  source: string;
  writingMethod: string;
  exportRule: string;
}

export interface StandardFormDefinition {
  code: string;
  title: string;
  pages: string[];
  fields: StandardFormFieldDefinition[];
  tables: Array<{ sourceElement: number; rows: string[][] }>;
  notes: string[];
}
