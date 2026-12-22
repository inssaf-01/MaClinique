import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ClinicModule } from "../clinic/clinic.module";
import { AdminController } from "./admin.controller";
import { AdminService } from "./admin.service";

@Module({ imports: [AuthModule, ClinicModule], controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
