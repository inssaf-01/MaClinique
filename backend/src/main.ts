import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import { json, urlencoded } from "express";
import { AppModule } from "./app.module";
import { runtimeMonitor } from "./health/runtime-monitor";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

  app.use(runtimeMonitor.middleware);
  // Medical files are sent as authenticated base64 payloads and are capped
  // again by the document service at 50 MB after decoding.
  app.use(json({ limit: "70mb" }));
  app.use(urlencoded({ extended: true, limit: "70mb" }));
  app.use(helmet());
  app.enableCors({ origin: webOrigin, credentials: true });
  app.setGlobalPrefix("api");
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));

  await app.listen(Number(process.env.PORT ?? 4000));
}

void bootstrap();

