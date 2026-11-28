import type { Project } from "../types";
import type {
  OpenedProjectBundle,
  ProjectSaveResult,
} from "../project/types";
import { invokeCommand } from "./commands";

export function saveProjectBundle(
  path: string,
  project: Project,
  embedAudio: boolean,
): Promise<ProjectSaveResult> {
  return invokeCommand<ProjectSaveResult>("save_project_bundle", {
    path,
    project,
    embedAudio,
  });
}

export function openProjectBundle(path: string): Promise<OpenedProjectBundle> {
  return invokeCommand<OpenedProjectBundle>("open_project_bundle", { path });
}
