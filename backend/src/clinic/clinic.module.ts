import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuthGuard } from "../auth/auth.guard";
import { AuthService } from "../auth/auth.service";
import { ClinicController } from "./clinic.controller";
import { ClinicService } from "./clinic.service";

@Module({
  imports: [AuthModule],
  controllers: [ClinicController],
  providers: [ClinicService, AuthService, AuthGuard],
})
export class ClinicModule {}
