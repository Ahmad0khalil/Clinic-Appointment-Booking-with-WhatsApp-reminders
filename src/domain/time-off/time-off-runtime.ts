import { timeOffRepository } from "../../db/time-off-repository";
import { createTimeOffService } from "./time-off";

export const timeOffService = createTimeOffService(timeOffRepository);
