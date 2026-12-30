import { createStaffAuthService } from "./staff-auth-service";
import { staffAuthRepository } from "./staff-auth-repository";
import { verifyStaffPassword } from "./password";

export const staffAuthService = createStaffAuthService(
  staffAuthRepository,
  verifyStaffPassword,
);
