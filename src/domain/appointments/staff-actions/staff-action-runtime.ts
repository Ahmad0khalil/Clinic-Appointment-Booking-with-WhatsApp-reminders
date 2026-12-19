import { staffActionRepository } from "../../../db/staff-action-repository";
import { createStaffActionService } from "./staff-action-service";

export const staffActionService = createStaffActionService(
  staffActionRepository,
  process.env.PUBLIC_APP_URL,
);
