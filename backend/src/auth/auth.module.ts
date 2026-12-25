import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { PasswordResetService } from "./password-reset.service";
import { ResetMailer } from "./reset-mailer.service";

@Module({ controllers: [AuthController], providers: [AuthService, AuthGuard, PasswordResetService, ResetMailer], exports: [AuthService, AuthGuard, PasswordResetService] })
export class AuthModule {}
