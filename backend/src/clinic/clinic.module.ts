import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ClinicController } from "./clinic.controller";
import { ClinicService } from "./clinic.service";
import { PatientPortalController } from "./patient-portal.controller";
import { PatientPortalService } from "./patient-portal.service";

@Module({
  imports: [AuthModule],
  controllers: [ClinicController, PatientPortalController],
  providers: [ClinicService, PatientPortalService],
})
export class ClinicModule {}
