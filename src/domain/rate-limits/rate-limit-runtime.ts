import { rateLimitRepository } from "../../db/rate-limit-repository";
import { createRateLimitService } from "./rate-limit-service";

export const rateLimitService = createRateLimitService(rateLimitRepository);
