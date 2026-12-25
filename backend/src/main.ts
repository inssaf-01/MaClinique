import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { json, urlencoded } from "express";
import { AppModule } from "./app.module";
import { runtimeMonitor } from "./health/runtime-monitor";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configuredOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);

  app.use(runtimeMonitor.middleware);
  // Medical files are sent as authenticated base64 payloads and are capped
  // again by the document service at 50 MB after decoding.
  app.use(json({ limit: "70mb" }));
  app.use(urlencoded({ extended: true, limit: "70mb" }));
  app.use(helmet());
  app.enableCors({
    origin: (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
      if (!origin || configuredOrigins.includes(origin)) callback(null, true);
      else callback(new Error("Origine non autorisée."), false);
    },
    credentials: true,
  });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));

  await app.listen(Number(process.env.PORT ?? 4000));
}

void bootstrap();

