import { auditRepository } from "../../db/audit-repository";
import { createAuditService } from "./audit-service";

export const auditService = createAuditService(auditRepository);
