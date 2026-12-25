/**
 * TEMPORARY: sends panel storage calls to Supabase, or to in-memory sample data
 * during local development without it. See mock/mockMode.ts for how to remove.
 */
import { mockModeIsOn } from "./mock/mockMode";
import { mockStore } from "./mock/mockStore";
import * as supabaseStore from "./requirementStore";

type Store = typeof mockStore;

// Chosen on every call so that adding the Supabase keys takes effect at once.
const store = (): Store => (mockModeIsOn() ? mockStore : supabaseStore);

export const storeIsConfigured = () =>
  mockModeIsOn() || supabaseStore.storeIsConfigured();

export const downloadFile: Store["downloadFile"] = (...args) => store().downloadFile(...args);
export const createRequirement: Store["createRequirement"] = (...args) =>
  store().createRequirement(...args);
export const listRequirements: Store["listRequirements"] = () => store().listRequirements();
export const getRequirement: Store["getRequirement"] = (...args) =>
  store().getRequirement(...args);
export const updateRequirement: Store["updateRequirement"] = (...args) =>
  store().updateRequirement(...args);
export const deleteRequirement: Store["deleteRequirement"] = (...args) =>
  store().deleteRequirement(...args);
export const listResumes: Store["listResumes"] = (...args) => store().listResumes(...args);
export const getResume: Store["getResume"] = (...args) => store().getResume(...args);
export const createResume: Store["createResume"] = (...args) => store().createResume(...args);
export const updateResume: Store["updateResume"] = (...args) => store().updateResume(...args);
export const deleteResume: Store["deleteResume"] = (...args) => store().deleteResume(...args);
