import type { Project } from "../types";

export interface ProjectBundleFile {
  format: string;
  version: number;
  project: Project;
}

export interface ProjectSaveResult {
  path: string;
  embeddedAssets: number;
  warnings: string[];
}

export interface OpenedProjectBundle {
  project: Project;
  warnings: string[];
}
